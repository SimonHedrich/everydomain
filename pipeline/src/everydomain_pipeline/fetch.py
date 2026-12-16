"""Polite HTTP fetching with an on-disk cache.

Rules this module enforces for every source:

- one request at a time, with a minimum pause per host (ICANN's robots.txt asks for 10 s);
- a descriptive User-Agent that points at the project;
- a file cache: a cached copy younger than ``max_age`` is used without any request, an older
  one is revalidated with ``If-None-Match`` / ``If-Modified-Since`` where the server supports it;
- retries with backoff on rate limits, server errors and network failures.
"""

import email.utils
import logging
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urlsplit

import truststore

from .store import read_json, write_json

# Verify TLS against the operating system's trust store, not Python's bundled one: some
# registries (e.g. SIDN for .nl) use chains that only the OS store completes.
truststore.inject_into_ssl()

log = logging.getLogger(__name__)

USER_AGENT = f"everydomain-pipeline/{version('everydomain-pipeline')} (+https://github.com/SimonHedrich/everydomain)"

DEFAULT_DELAY = 1.0
"""Seconds between two requests to the same host unless ``HOST_DELAYS`` says otherwise."""

HOST_DELAYS = {
    "www.icann.org": 10.0,  # robots.txt: Crawl-delay: 10
}

RETRIES = 4

MAX_BACKOFF = 300.0
"""Longest wait honoured for ``Retry-After``; a server asking for more (some RDAP servers
say "come back tomorrow") gets the error raised instead, so one host can't stall a run."""


class NotFound(Exception):
    """The resource doesn't exist (HTTP 404/410, or a redirect where none is expected)."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Turns redirects into errors, so a moved/missing file can't pass as content."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@dataclass
class Response:
    """A fetched (or cached) resource."""

    path: Path
    """Local file holding the body."""
    fetched_at: datetime
    """When the body was last confirmed current by the server."""
    from_cache: bool
    """True if no full download was needed (fresh cache or HTTP 304)."""

    def text(self) -> str:
        """Return the body decoded as UTF-8."""
        return self.path.read_text(encoding="utf-8")


@dataclass
class Fetcher:
    """Sequential HTTP client with per-host pacing and a file cache.

    ``refresh=True`` ignores ``max_age`` and revalidates every cached file.
    """

    refresh: bool = False
    _last_request: dict[str, float] = field(default_factory=dict)
    _opener: urllib.request.OpenerDirector = field(
        default_factory=lambda: urllib.request.build_opener(_NoRedirect)
    )

    def get(self, url: str, dest: Path, max_age: timedelta | None = None) -> Response:
        """Return ``url`` from the cache at ``dest``, downloading it if needed.

        ``max_age=None`` means a cached copy never expires (unless ``refresh`` is set).
        Raises :class:`NotFound` for 404/410 and for redirects.
        """
        meta_path = dest.with_name(dest.name + ".meta.json")
        meta = read_json(meta_path, {}) if dest.exists() else {}
        now = datetime.now(UTC)
        if meta and not self.refresh:
            fetched_at = datetime.fromisoformat(meta["fetched_at"])
            if max_age is None or now - fetched_at < max_age:
                return Response(dest, fetched_at, from_cache=True)

        headers = {"User-Agent": USER_AGENT}
        if meta.get("etag"):
            headers["If-None-Match"] = meta["etag"]
        if meta.get("last_modified"):
            headers["If-Modified-Since"] = meta["last_modified"]

        status, body, resp_headers = self._request(url, headers)
        if status == 304:
            meta["fetched_at"] = now.isoformat()
            write_json(meta_path, meta)
            return Response(dest, now, from_cache=True)

        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_name(dest.name + ".tmp")
        tmp.write_bytes(body)
        tmp.replace(dest)
        write_json(
            meta_path,
            {
                "url": url,
                "fetched_at": now.isoformat(),
                "etag": resp_headers.get("ETag"),
                "last_modified": resp_headers.get("Last-Modified"),
            },
        )
        return Response(dest, now, from_cache=False)

    def get_bytes(self, url: str) -> bytes:
        """Download ``url`` without caching it (for large files that are parsed and dropped).

        Raises :class:`NotFound` for 404/410 and for redirects.
        """
        _, body, _ = self._request(url, {"User-Agent": USER_AGENT})
        return body

    def _request(self, url: str, headers: dict[str, str]) -> tuple[int, bytes, dict]:
        """Send one GET, pacing per host and retrying transient failures."""
        host = urlsplit(url).hostname or ""
        delay = HOST_DELAYS.get(host, DEFAULT_DELAY)
        for attempt in range(1, RETRIES + 1):
            wait = self._last_request.get(host, 0) + delay - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self._last_request[host] = time.monotonic()
            log.debug("GET %s", url)
            try:
                req = urllib.request.Request(url, headers=headers)
                with self._opener.open(req, timeout=60) as resp:
                    return resp.status, resp.read(), dict(resp.headers)
            except urllib.error.HTTPError as e:
                if e.code == 304:
                    return 304, b"", dict(e.headers)
                if e.code in (404, 410) or 300 <= e.code < 400:
                    raise NotFound(f"{url}: HTTP {e.code}") from None
                if e.code != 429 and e.code < 500 or attempt == RETRIES:
                    raise
                backoff = _retry_after(e.headers.get("Retry-After")) or delay * 2**attempt
                if backoff > MAX_BACKOFF:
                    raise
                log.warning("%s: HTTP %s, retrying in %.0f s", url, e.code, backoff)
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                if attempt == RETRIES:
                    raise
                backoff = delay * 2**attempt
                log.warning("%s: %s, retrying in %.0f s", url, e, backoff)
            time.sleep(backoff)
        raise AssertionError("unreachable")


def _retry_after(value: str | None) -> float | None:
    """Parse a ``Retry-After`` header (seconds or HTTP date) into seconds to wait."""
    if not value:
        return None
    if value.isdigit():
        return float(value)
    try:
        when = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    return max(0.0, (when - datetime.now(UTC)).total_seconds())
