"""Tranco: how many of the world's most visited sites use each TLD.

The Tranco list (tranco-list.eu) ranks the top 1 million registrable domains by combining five
providers (Chrome UX Report, Farsight, Majestic, Cloudflare Radar, Cisco Umbrella) over 30
days. It is the research community's standard popularity list and free to use.

Counting list entries per TLD gives a popularity signal that registration numbers miss: a TLD
with few registrations but many top sites (.io, .ai) is used by real projects, one with many
registrations but no top sites is mostly parked or spam.

Output: ``data/interim/tranco.json`` – per TLD the number of entries in the top 1k, 10k, 100k
and 1M, and its three best-ranked domains.
"""

import csv
import io
import json
import logging
import zipfile
from collections import defaultdict
from datetime import timedelta

from .fetch import Fetcher
from .paths import INTERIM_DIR, RAW_DIR
from .store import write_json

log = logging.getLogger(__name__)

LATEST_URL = "https://tranco-list.eu/api/lists/date/latest"
LIST_URL = "https://tranco-list.eu/download/{list_id}/1000000"
RAW = RAW_DIR / "tranco"
OUT = INTERIM_DIR / "tranco.json"
MAX_AGE = timedelta(days=6)
TIERS = (1_000, 10_000, 100_000, 1_000_000)
TOP_PER_TLD = 3


def run(fetcher: Fetcher) -> None:
    """Fetch the newest Tranco list (cached for a week) and write per-TLD counts."""
    meta_resp = fetcher.get(LATEST_URL, RAW / "latest.json", MAX_AGE)
    meta = json.loads(meta_resp.text())
    list_id = meta["list_id"]
    url = LIST_URL.format(list_id=list_id)
    body = fetcher.get(url, RAW / f"top-1m-{list_id}.csv", None).path.read_bytes()
    if body[:2] == b"PK":  # the download is sometimes served zipped
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            body = z.read(z.namelist()[0])
    tlds = count_by_tld(body.decode("utf-8"))
    write_json(
        OUT,
        {
            "source": {
                "name": "Tranco top 1M",
                "url": f"https://tranco-list.eu/list/{list_id}/1000000",
                "list_id": list_id,
            },
            "as_of": meta["created_on"][:10],
            "tiers": list(TIERS),
            "tlds": tlds,
        },
    )
    log.info("Tranco: list %s, %d TLDs, wrote %s", list_id, len(tlds), OUT)


def count_by_tld(text: str) -> dict[str, dict]:
    """Count ``rank,domain`` rows per TLD.

    Returns ``{tld: {"top_1000": n, ..., "top_1000000": n, "best": [[rank, domain], ...]}}``
    with the ``TOP_PER_TLD`` best-ranked domains of each TLD.
    """
    counts: dict[str, dict] = defaultdict(lambda: {f"top_{t}": 0 for t in TIERS} | {"best": []})
    for row in csv.reader(io.StringIO(text)):
        if len(row) < 2 or not row[0].isdigit():
            continue
        rank, domain = int(row[0]), row[1].strip().lower().rstrip(".")
        tld = domain.rsplit(".", 1)[-1]
        entry = counts[tld]
        for t in TIERS:
            if rank <= t:
                entry[f"top_{t}"] += 1
        if len(entry["best"]) < TOP_PER_TLD:
            entry["best"].append([rank, domain])
    return dict(counts)
