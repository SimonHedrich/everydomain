"""Desirable names: is ``<word>.<tld>`` registered, free, registry-held or for sale.

For a short list of sought-after words (``data/manual/names.txt``) in the TLDs that the most
top sites use (Tranco), each name is checked in two independent ways:

1. **RDAP** at the registry (server from IANA's bootstrap file): HTTP 404 means the registry
   has no registration. A record whose registrar has an IANA ID from the block ICANN reserves
   for registry operators (9994–9999) means the registry holds the name itself (reserved or
   premium inventory).
2. **DNS** – the name's NS records. A delegated name is registered even if RDAP is missing or
   blocked. Nameservers of a domain marketplace or parking service mean the name is listed for
   sale or parked for ad revenue – a strong hint, not proof.

Statuses: ``available`` (RDAP 404 and not in DNS; may still be reserved or premium-priced –
registries answer 404 for both), ``reserved`` (held by the registry), ``for_sale``
(marketplace nameservers), ``parked``, ``in_use`` (other nameservers), ``registered``
(registered, not delegated), ``unknown`` (no RDAP answer and not in DNS – can't tell).

Results are cached per name in ``data/raw/names/results.json`` and re-checked after
``RECHECK_AFTER``. Output: ``data/interim/names.json``.
"""

import json
import logging
import urllib.error
from datetime import UTC, date, datetime, timedelta

import dns.exception
import dns.resolver

from .fetch import Fetcher, NotFound
from .paths import INTERIM_DIR, RAW_DIR, REPO_ROOT
from .store import read_json, write_json

log = logging.getLogger(__name__)

WORDS_FILE = REPO_ROOT / "data" / "manual" / "names.txt"
CACHE = RAW_DIR / "names" / "results.json"
OUT = INTERIM_DIR / "names.json"
RECHECK_AFTER = timedelta(days=30)
TLD_COUNT = 60
"""How many TLDs to check: the ones with the most entries in the Tranco top 1M."""
EXCLUDED_TLDS = {"gov", "edu", "mil", "int", "arpa"}
"""Restricted to institutions – nobody can buy a word there, so checking it misleads."""
SAVE_EVERY = 25

REGISTRY_REGISTRAR_IDS = range(9994, 10000)
"""IANA registrar IDs ICANN reserves for registry operators (registry-held names)."""

MARKETPLACE_NS = {
    "afternic.com": "Afternic",
    "dan.com": "Dan.com",
    "sedoparking.com": "Sedo",
    "uniregistrymarket.link": "Uniregistry Market",
}
"""Nameserver domains of marketplaces that show a "this domain is for sale" page."""

PARKING_NS = {
    "bodis.com": "Bodis",
    "parkingcrew.net": "ParkingCrew",
    "above.com": "Above.com",
}
"""Nameserver domains of parking services (ads, often with a sale link)."""


def run(fetcher: Fetcher, limit: int | None = None) -> None:
    """Check every word in every selected TLD and write ``data/interim/names.json``.

    Needs ``iana.json`` (RDAP servers) and ``tranco.json`` (TLD choice) in ``data/interim/``.
    ``limit`` caps the number of new checks (testing).
    """
    words = read_words()
    iana = {t["tld"]: t for t in read_json(INTERIM_DIR / "iana.json")["tlds"]}
    tranco = read_json(INTERIM_DIR / "tranco.json")["tlds"]
    tlds = pick_tlds(tranco, iana)
    cache = read_json(CACHE, {})
    todo = [
        f"{w}.{t}"
        for t in tlds
        for w in words
        if _stale(cache.get(f"{w}.{t}"), refresh=fetcher.refresh)
    ]
    if limit is not None:
        todo = todo[:limit]
    log.info("Names: %d words × %d TLDs, %d to check", len(words), len(tlds), len(todo))

    resolver = dns.resolver.Resolver()
    resolver.lifetime = 8
    try:
        for i, name in enumerate(todo, 1):
            tld = name.rsplit(".", 1)[1]
            cache[name] = check(fetcher, resolver, name, iana[tld]["rdap"])
            if i % SAVE_EVERY == 0:
                write_json(CACHE, cache)
                log.info("Names: %d/%d", i, len(todo))
    finally:
        write_json(CACHE, cache)

    results = {f"{w}.{t}": cache[f"{w}.{t}"] for t in tlds for w in words if f"{w}.{t}" in cache}
    write_json(
        OUT,
        {
            "source": {
                "name": "Registry RDAP servers and DNS",
                "url": "https://data.iana.org/rdap/dns.json",
            },
            "as_of": max((r["checked"] for r in results.values()), default=None),
            "words": words,
            "tlds": tlds,
            "names": results,
        },
    )
    log.info("Names: %d results, wrote %s", len(results), OUT)


def read_words() -> list[str]:
    """Return the words in ``data/manual/names.txt`` (one per line, ``#`` comments)."""
    lines = WORDS_FILE.read_text(encoding="utf-8").splitlines()
    return [w.strip().lower() for w in lines if w.strip() and not w.startswith("#")]


def pick_tlds(tranco: dict, iana: dict) -> list[str]:
    """Return the ``TLD_COUNT`` open, active TLDs with the most Tranco top-1M entries."""
    ranked = sorted(
        (t for t in tranco if iana.get(t, {}).get("status") == "active" and t not in EXCLUDED_TLDS),
        key=lambda t: -tranco[t]["top_1000000"],
    )
    return ranked[:TLD_COUNT]


def check(fetcher: Fetcher, resolver: dns.resolver.Resolver, name: str, rdap: list[str]) -> dict:
    """Check one domain name via RDAP and DNS and return its status record."""
    result: dict = {"checked": date.today().isoformat()}
    rdap_state = None  # "found", "not_found" or None (no answer)
    if rdap:
        try:
            body = fetcher.get_bytes(rdap[0].rstrip("/") + "/domain/" + name)
            record = json.loads(body)
            rdap_state = "found"
            result |= parse_rdap(record)
        except NotFound:
            rdap_state = "not_found"
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as e:
            log.debug("Names: %s: RDAP failed: %s", name, e)
    nameservers = lookup_ns(resolver, name)
    if nameservers is None and rdap_state is None:
        result["dns_error"] = True
    result["nameservers"] = nameservers or []
    result["status"], result["via"] = classify(rdap_state, nameservers, result)
    return result


def parse_rdap(record: dict) -> dict:
    """Extract registrar, its IANA ID and the registration year from an RDAP domain record."""
    out: dict = {}
    for event in record.get("events", []):
        if event.get("eventAction") == "registration" and event.get("eventDate"):
            out["registered"] = event["eventDate"][:10]
    for entity in record.get("entities", []):
        if "registrar" not in entity.get("roles", []):
            continue
        for pid in entity.get("publicIds", []):
            if pid.get("type") == "IANA Registrar ID" and str(pid.get("identifier")).isdigit():
                out["registrar_id"] = int(pid["identifier"])
        vcard = entity.get("vcardArray", [None, []])[1]
        for field in vcard:
            if field[0] == "fn" and field[3]:
                out["registrar"] = field[3]
    return out


def lookup_ns(resolver: dns.resolver.Resolver, name: str) -> list[str] | None:
    """Return the name's NS hostnames, ``[]`` if it isn't delegated, ``None`` on DNS errors."""
    try:
        answer = resolver.resolve(name, "NS")
        return sorted(str(r.target).rstrip(".").lower() for r in answer)
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return []
    except (dns.resolver.NoNameservers, dns.exception.Timeout):
        return None


def classify(rdap_state: str | None, nameservers: list[str] | None, info: dict) -> tuple:
    """Return ``(status, via)`` from the RDAP outcome and the nameservers.

    ``via`` says which checks support the status: ``rdap+dns``, ``rdap`` or ``dns``.
    """
    checks = ("rdap" if rdap_state else "", "dns" if nameservers is not None else "")
    via = "+".join(x for x in checks if x)
    if info.get("registrar_id") in REGISTRY_REGISTRAR_IDS:
        return "reserved", via
    if nameservers:
        for suffix, label in MARKETPLACE_NS.items():
            if any(ns == suffix or ns.endswith("." + suffix) for ns in nameservers):
                info["marketplace"] = label
                return "for_sale", via
        for suffix, label in PARKING_NS.items():
            if any(ns == suffix or ns.endswith("." + suffix) for ns in nameservers):
                info["parking"] = label
                return "parked", via
        return "in_use", via
    if rdap_state == "found":
        return "registered", via
    if rdap_state == "not_found" and nameservers == []:
        return "available", via
    return "unknown", via


def _stale(entry: dict | None, refresh: bool) -> bool:
    """Return True if a cached result is missing, too old, or ``refresh`` is set."""
    if entry is None or refresh:
        return True
    checked = datetime.fromisoformat(entry["checked"]).replace(tzinfo=UTC)
    return datetime.now(UTC) - checked > RECHECK_AFTER
