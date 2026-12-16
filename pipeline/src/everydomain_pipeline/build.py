"""Build the site dataset: merge every source into ``data/out/``.

Runs offline. Reads the parsed sources in ``data/interim/`` (written by the fetch steps) and
the hand-curated tables in ``data/manual/`` (committed, every row with a source URL), and
writes the files the site reads:

- ``tlds.json`` – one record per string in the IANA root zone database (active, retired,
  reserved), with type, operator, parent company, registrations, growth, prices, popularity
  and registration policy;
- ``operators.json`` – parent companies with their TLDs and totals;
- ``names.json`` – availability of sought-after names (step ``names``);
- ``sales.json`` – record domain sales;
- ``meta.json`` – every source with its URL and as-of date, plus headline totals.

Every value keeps its provenance: per-TLD fields that don't come from IANA carry the source
key listed in ``meta.json``. Missing inputs are skipped with a warning, so a partial run still
builds.
"""

import csv
import logging
import re
import statistics
import unicodedata
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

import pycountry

from .paths import INTERIM_DIR, OUT_DIR, REPO_ROOT
from .store import read_json, write_json

log = logging.getLogger(__name__)

MANUAL_DIR = REPO_ROOT / "data" / "manual"

SPONSORED = {
    "aero", "asia", "cat", "coop", "edu", "gov", "int", "jobs", "mil", "mobi", "museum",
    "post", "tel", "travel", "xxx",
}  # fmt: skip
"""TLDs IANA classed as "sponsored": created for a community with its own eligibility rules
(the 2000–2011 rounds and the original restricted ones). IANA's 2026 root zone database no
longer shows the class, so it is kept here."""

RESTRICTED = {
    "edu": "US post-secondary institutions accredited by an agency on the US Department of "
    "Education's list",
    "gov": "US government entities only",
    "mil": "US Department of Defense only",
    "int": "Organisations established by international treaty",
    "aero": "The aviation community",
    "coop": "Cooperatives",
    "museum": "Museums",
    "post": "Postal services (UPU members)",
    "jobs": "Human-resources sites of employers",
    "arpa": "Internet infrastructure (IANA/IAB)",
}
"""Eligibility rules of the restricted legacy TLDs, from IANA's pages and the sponsors'
policies (see docs/data-sources.md)."""

CC_EXCEPTIONS = {"uk": "GB", "ac": "SH", "su": None, "eu": None}
"""ccTLDs whose code isn't the ISO 3166-1 code of their territory (.uk = GB, .ac = Ascension,
part of Saint Helena) or that have no country (.su = former USSR, .eu = European Union)."""

CC_NAMES = {"su": "Soviet Union (former)", "eu": "European Union", "ac": "Ascension Island"}


def run() -> None:
    """Read ``data/interim/`` and ``data/manual/`` and write every file in ``data/out/``."""
    iana = read_json(INTERIM_DIR / "iana.json")
    if iana is None:
        raise SystemExit("build: data/interim/iana.json missing – run the 'iana' step first")
    sources = {"iana": _source(iana)}

    gtlds = _load(INTERIM_DIR / "icann-gtlds.json", sources, "icann")
    regs = _load(INTERIM_DIR / "icann-registrations.json", sources, "icann_reports")
    prices = _load(INTERIM_DIR / "prices.json", sources, None)
    tranco = _load(INTERIM_DIR / "tranco.json", sources, "tranco")
    names = _load(INTERIM_DIR / "names.json", sources, "names")
    if prices:
        for key, reg in prices["registrars"].items():
            sources[key] = {"name": reg["name"], "url": reg["url"], "as_of": reg["as_of"]}

    parents = read_csv(MANUAL_DIR / "operators.csv")
    backends = read_csv(MANUAL_DIR / "backends.csv")
    cc_regs = {r["tld"]: r for r in read_csv(MANUAL_DIR / "cctld-registrations.csv")}
    cc_policy = {r["tld"]: r for r in read_csv(MANUAL_DIR / "cctld-policies.csv")}
    sales = read_csv(MANUAL_DIR / "record-sales.csv")
    if cc_regs:
        sources["registries"] = {
            "name": "ccTLD registry statistics (curated, one source URL per TLD)",
            "url": "data/manual/cctld-registrations.csv",
            "as_of": max(r["as_of"] for r in cc_regs.values()),
        }

    icann_by_tld = {g["tld"]: g for g in (gtlds or {}).get("gtlds", [])}
    parent_of = {_norm(r["manager"]): r["parent"] for r in parents}
    canonical: dict[str, str] = {}
    tlds = []
    for entry in sorted(iana["tlds"], key=lambda t: t["tld"]):
        tld = entry["tld"]
        record = base_record(entry, icann_by_tld.get(tld))
        record["parent"] = parent_of.get(_norm(record["manager"] or "")) or (
            # spelling variants of one organisation ("Datacom Co.,Ltd." / "Datacom Co., Ltd")
            canonical.setdefault(_norm(record["manager"]), record["manager"])
            if record["manager"]
            else None
        )
        record["backend"] = backend_of(entry.get("rdap") or [], backends)
        record["registrations"] = registrations(tld, regs, cc_regs.get(tld))
        record["prices"] = tld_prices(tld, prices)
        record["popularity"] = popularity(tld, tranco)
        record["policy"] = policy(tld, record, cc_policy.get(tld))
        tlds.append(record)

    operators = build_operators(tlds)
    names_out = build_names(names, {t["tld"]: t for t in tlds})
    sales_out = [_sale(r) for r in sales]
    meta = build_meta(tlds, operators, sources)

    write_json(OUT_DIR / "tlds.json", {"as_of": meta["as_of"], "tlds": tlds})
    write_json(OUT_DIR / "operators.json", {"as_of": meta["as_of"], "operators": operators})
    write_json(OUT_DIR / "names.json", names_out)
    write_json(OUT_DIR / "sales.json", {"sales": sales_out})
    write_json(OUT_DIR / "meta.json", meta)
    log.info(
        "Build: %d strings (%d active), %d operators, %d names, %d sales → %s",
        len(tlds),
        meta["totals"]["active"],
        len(operators),
        len(names_out.get("names", {})),
        len(sales_out),
        OUT_DIR,
    )


# --- per-TLD parts ---------------------------------------------------------------------


def base_record(entry: dict, gtld: dict | None) -> dict:
    """Combine an IANA entry and its ICANN gTLD record into the identity part of a record.

    ``kind`` is one of ``generic``, ``brand``, ``sponsored``, ``country``, ``special``
    (special-use and infrastructure strings such as .arpa or .onion) and ``test``.
    """
    tld = entry["tld"]
    brand = bool(gtld and gtld["brand"])
    if entry["type"] == "country-code":
        kind = "country"
    elif entry["type"] == "test":
        kind = "test"
    elif entry["type"] == "special-use":
        kind = "special"
    elif brand:
        kind = "brand"
    elif tld in SPONSORED:
        kind = "sponsored"
    else:
        kind = "generic"
    return {
        "tld": tld,
        "label": entry["label"],
        "idn": tld.startswith("xn--"),
        "script": entry.get("script"),
        "transliteration": entry.get("transliteration"),
        "kind": kind,
        "status": entry["status"],
        "country": country(tld, entry) if kind == "country" else None,
        "manager": _clean(entry.get("manager")),
        "manager_country": entry.get("manager_country"),
        "website": entry.get("website"),
        "whois": entry.get("whois"),
        "rdap": (entry.get("rdap") or [None])[0],
        "delegated": (gtld or {}).get("delegated") or entry.get("status_since"),
        "first_report": (entry.get("reports") or [{}])[0].get("date"),
        "contract_signed": (gtld or {}).get("contract_signed"),
        "removed": (gtld or {}).get("removed"),
        "brand": brand,
    }


def country(tld: str, entry: dict) -> dict | None:
    """Return ``{code, name, numeric}`` (ISO 3166-1) of the territory a ccTLD stands for.

    IDN ccTLDs carry their ISO code on the IANA page; ASCII ccTLDs are the code itself,
    except the cases in :data:`CC_EXCEPTIONS`.
    """
    code = entry.get("country_code") or CC_EXCEPTIONS.get(tld, tld.upper())
    if code is None:
        return {"code": None, "name": CC_NAMES.get(tld, tld), "numeric": None}
    c = pycountry.countries.get(alpha_2=code.upper())
    if c is None:
        return {"code": code.upper(), "name": CC_NAMES.get(tld, entry.get("manager_country")),
                "numeric": None}  # fmt: skip
    name = CC_NAMES.get(tld) or getattr(c, "common_name", None) or c.name
    return {"code": c.alpha_2, "name": name, "numeric": c.numeric}


def backend_of(rdap: list[str], backends: list[dict]) -> str | None:
    """Name the technical registry provider from the host of the TLD's RDAP server.

    Most registries outsource their database to a back-end provider; its RDAP host gives it
    away (``rdap.identitydigital.services`` → Identity Digital). Unknown hosts give the host's
    registrable domain.
    """
    if not rdap:
        return None
    host = urlsplit(rdap[0]).hostname or ""
    for row in backends:
        if host == row["host_suffix"] or host.endswith("." + row["host_suffix"]):
            return row["backend"]
    return ".".join(host.split(".")[-2:])


def registrations(tld: str, regs: dict | None, cc: dict | None) -> dict | None:
    """Return registered domains with source and date, and growth where history allows.

    gTLDs: ICANN's monthly report (``yoy`` = change against the same month a year before,
    when that month is cached). ccTLDs: the registry's published figure from
    ``cctld-registrations.csv``; ``source_kind`` says whether the figure is the registry's own
    or an aggregator's estimate.
    """
    if regs and tld in regs["tlds"]:
        r = regs["tlds"][tld]
        out = {
            "count": r["total_domains"],
            "as_of": regs["as_of"],
            "source": "icann_reports",
            "adds": r["adds"],
            "deletes": r["deletes"],
            "registrars": r["registrars"],
        }
        year, month = map(int, regs["month"].split("-"))
        before = regs.get("history", {}).get(f"{year - 1:04d}-{month:02d}", {}).get(tld)
        if before:
            out["count_year_before"] = before
            out["yoy"] = round(r["total_domains"] / before - 1, 4)
        return out
    if cc and cc.get("domains"):
        return {
            "count": int(cc["domains"]),
            "as_of": cc["as_of"],
            "source": "registries",
            "source_kind": cc.get("source_kind") or "registry",
            "source_url": cc["source_url"],
            "note": cc.get("source_note") or None,
        }
    return None


def tld_prices(tld: str, prices: dict | None) -> dict | None:
    """Return ``{registrar: {registration, renewal, transfer}}`` for the TLD, USD per year."""
    if not prices:
        return None
    out = {k: r["prices"][tld] for k, r in prices["registrars"].items() if tld in r["prices"]}
    return out or None


def popularity(tld: str, tranco: dict | None) -> dict | None:
    """Return the TLD's Tranco counts (top 1k … 1M) and its best-ranked domains."""
    if not tranco or tld not in tranco["tlds"]:
        return None
    return tranco["tlds"][tld]


def policy(tld: str, record: dict, cc: dict | None) -> dict:
    """Summarise who may register: open, partial, restricted, closed, none or unknown.

    ``partial`` means open with conditions, e.g. a local contact or a trustee service.

    Brand TLDs (ICANN Specification 13) are closed to the public; legacy restricted TLDs
    have their eligibility rule; ccTLDs use the curated policy table.
    """
    out: dict = {"access": "open" if record["kind"] == "generic" else "unknown"}
    if record["kind"] == "brand":
        out = {"access": "closed", "note": "Brand TLD: only the brand owner and its affiliates"}
    elif tld in RESTRICTED:
        out = {"access": "restricted", "note": RESTRICTED[tld]}
    elif record["kind"] == "sponsored":
        out = {"access": "open", "note": "Sponsored TLD, registration now open to everyone"}
    elif record["kind"] in ("special", "test"):
        out = {"access": "none", "note": "Not open for registration"}
    if cc:
        presence = cc.get("local_presence")
        fact, _, more = (cc.get("fact") or "").partition("(More sources:")
        more_urls = re.findall(r"https?://[^\s,;)]+", more)
        out = {
            "access": {"yes": "restricted", "partial": "partial", "no": "open"}.get(
                presence, "unknown"
            ),
            "local_presence": presence or None,
            "note": cc.get("local_presence_note") or None,
            "direct_second_level": cc.get("direct_second_level") or None,
            "registry": cc.get("registry") or None,
            "fact": fact.strip() or None,
            "source_url": cc.get("source_url") or None,
            "more_sources": more_urls or None,
        }
    return {k: v for k, v in out.items() if v is not None}


# --- aggregates --------------------------------------------------------------------------


def build_operators(tlds: list[dict]) -> list[dict]:
    """Group active TLDs by parent company, with totals for registrations and top sites."""
    groups: dict[str, list[dict]] = defaultdict(list)
    for t in tlds:
        if t["status"] == "active" and t["parent"]:
            groups[t["parent"]].append(t)
    out = []
    for parent, members in groups.items():
        regs = [m["registrations"]["count"] for m in members if m["registrations"]]
        kinds = defaultdict(int)
        for m in members:
            kinds[m["kind"]] += 1
        out.append(
            {
                "name": parent,
                "slug": slug(parent),
                "tlds": sorted(m["tld"] for m in members),
                "entities": sorted({m["manager"] for m in members if m["manager"]}),
                "countries": sorted(
                    {m["manager_country"] for m in members if m["manager_country"]}
                ),
                "kinds": dict(sorted(kinds.items())),
                "registrations": sum(regs) if regs else None,
                "top_sites": sum((m["popularity"] or {}).get("top_1000000", 0) for m in members),
            }
        )
    out.sort(key=lambda o: (-len(o["tlds"]), o["name"]))
    return out


def build_names(names: dict | None, tlds: dict) -> dict:
    """Return the availability results with the matching TLD prices attached."""
    if not names:
        return {}
    out = {}
    for name, r in names["names"].items():
        keep = {k: r[k] for k in ("status", "via", "registered", "registrar", "marketplace",
                                  "parking", "checked") if r.get(k)}  # fmt: skip
        tld = name.rsplit(".", 1)[1]
        access = tlds[tld]["policy"]["access"] if tld in tlds else "unknown"
        if keep["status"] == "available" and access in ("partial", "restricted"):
            # free, but only for registrants who meet the TLD's local-presence rules
            keep["condition"] = tlds[tld]["policy"].get("note") or "local presence required"
        out[name] = keep
    return {
        "as_of": names["as_of"],
        "words": names["words"],
        "tlds": names["tlds"],
        "names": out,
        "renewal": {
            t: ((tlds[t]["prices"] or {}).get("porkbun") or {}).get("renewal")
            for t in names["tlds"]
        },
    }


def build_meta(tlds: list[dict], operators: list[dict], sources: dict) -> dict:
    """Return source list, newest as-of date and headline totals for the site."""
    active = [t for t in tlds if t["status"] == "active"]
    renewals = [
        t["prices"]["porkbun"]["renewal"]
        for t in active
        if t["prices"] and "porkbun" in t["prices"] and "renewal" in t["prices"]["porkbun"]
    ]
    kinds = defaultdict(int)
    for t in active:
        kinds[t["kind"]] += 1
    return {
        "as_of": max(s["as_of"] for s in sources.values() if s.get("as_of")),
        "sources": sources,
        "totals": {
            "strings": len(tlds),
            "active": len(active),
            "retired": sum(t["status"] == "retired" for t in tlds),
            "kinds": dict(sorted(kinds.items())),
            "idn": sum(t["idn"] for t in active),
            "operators": len(operators),
            "registrations": sum(t["registrations"]["count"] for t in active if t["registrations"]),
            "with_registrations": sum(bool(t["registrations"]) for t in active),
            "with_price": len(renewals),
            "median_renewal": round(statistics.median(renewals), 2) if renewals else None,
        },
    }


# --- helpers -----------------------------------------------------------------------------


def read_csv(path: Path) -> list[dict]:
    """Return the rows of a curated CSV as dicts, ``[]`` if the file doesn't exist."""
    if not path.exists():
        log.warning("Build: %s missing, skipped", path.relative_to(REPO_ROOT))
        return []
    with path.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        rows = []
        for row in reader:
            if None in row:  # more fields than the header: an unquoted comma
                raise ValueError(
                    f"{path.name}, line {reader.line_num}: more fields than columns – "
                    "quote values that contain commas"
                )
            rows.append({k: (v or "").strip() for k, v in row.items()})
        return rows


def slug(name: str) -> str:
    """Return a URL slug: ``"Registry Services, LLC"`` → ``registry-services-llc``."""
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")[:80] or "operator"


def _load(path: Path, sources: dict, key: str | None) -> dict | None:
    """Read an interim file and register its source under ``key``; warn if it's missing."""
    data = read_json(path)
    if data is None:
        log.warning("Build: %s missing, skipped", path.relative_to(REPO_ROOT))
        return None
    if key:
        sources[key] = _source(data)
    return data


def _source(data: dict) -> dict:
    """Return ``{name, url, as_of}`` from an interim file's provenance fields."""
    src = data["source"]
    as_of = data["as_of"]
    if isinstance(as_of, dict):  # IANA: several publication dates (and a zone serial)
        as_of = max(v[:10] for v in as_of.values() if v and re.match(r"\d{4}-\d\d-\d\d", v))
    return {
        "name": src["name"],
        "url": src.get("url") or (src.get("urls") or [None])[0],
        "as_of": as_of,
    }


def _sale(row: dict) -> dict:
    """Convert a record-sales CSV row (strings) into typed values."""
    return {
        "domain": row["domain"],
        "tld": row["tld"],
        "price_usd": int(row["price_usd"]),
        "year": int(row["year"]) if row["year"].isdigit() else None,
        "note": row.get("price_note") or None,
        "buyer": row.get("buyer") or None,
        "source_url": row["source_url"],
        "list": row["list"],
    }


def _norm(name: str) -> str:
    """Normalise an organisation name for matching (case, spaces, punctuation)."""
    return re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()


def _clean(name: str | None) -> str | None:
    """Collapse whitespace and strip stray quotes from an organisation name."""
    if not name:
        return None
    return re.sub(r"\s+", " ", name).strip().strip('"').replace('""', '"')
