"""ICANN: gTLD contracts and monthly registry reports.

Sources:

- ``gtlds.json`` – every gTLD with a registry agreement: operator, operator country,
  contract and delegation dates, brand flag (Specification 13), removal;
- monthly registry transaction reports, one CSV per gTLD and month, published about three
  months late. Only the ``Totals`` row and the number of registrars are kept.

ICANN's robots.txt asks for 10 s between requests, so one month of reports (~1,100 files)
takes about three hours. The step is resumable: totals are kept per TLD and month in
``data/history/icann-mrr-totals.json`` (committed – it is the registration history), so an
interrupted run continues where it stopped and a re-run only fetches what's missing.

Output: ``data/interim/icann-gtlds.json`` and ``data/interim/icann-registrations.json``.
"""

import csv
import io
import logging
from datetime import UTC, date, datetime, timedelta

from .fetch import Fetcher, NotFound
from .paths import HISTORY_DIR, INTERIM_DIR, RAW_DIR
from .store import read_json, write_json

log = logging.getLogger(__name__)

GTLDS_URL = "https://www.icann.org/resources/registries/gtlds/v2/gtlds.json"
REPORT_URL = (
    "https://www.icann.org/sites/default/files/mrr/{tld}/{tld}-transactions-{yyyymm}-en.csv"
)

RAW = RAW_DIR / "icann"
TOTALS_CACHE = HISTORY_DIR / "icann-mrr-totals.json"
"""Totals per month and gTLD. Committed: it is the registration history (growth needs the
month a year back), small (~100 KB a month), and slow to rebuild (~3 h per month)."""
GTLDS_OUT = INTERIM_DIR / "icann-gtlds.json"
REGISTRATIONS_OUT = INTERIM_DIR / "icann-registrations.json"

GTLDS_MAX_AGE = timedelta(hours=12)
MISSING_RETRY_AFTER = timedelta(days=7)
"""A report that was missing is asked for again after this long."""
PROBE_TLD = "xyz"
"""Large, long-lived gTLD used to find the newest published month."""
SAVE_EVERY = 20


def run_gtlds(fetcher: Fetcher) -> list[dict]:
    """Fetch ``gtlds.json`` (cached), write ``data/interim/icann-gtlds.json``, return the gTLDs."""
    resp = fetcher.get(GTLDS_URL, RAW / "gtlds.json", GTLDS_MAX_AGE)
    data = read_json(resp.path)
    gtlds = sorted((parse_gtld(g) for g in data["gTLDs"]), key=lambda g: g["tld"])
    write_json(
        GTLDS_OUT,
        {
            "source": {"name": "ICANN", "url": GTLDS_URL},
            "as_of": data["updatedOn"][:10],
            "gtlds": gtlds,
        },
    )
    log.info("ICANN: %d gTLDs, wrote %s", len(gtlds), GTLDS_OUT)
    return gtlds


def parse_gtld(g: dict) -> dict:
    """Map one ``gtlds.json`` record to the dataset's field names."""
    return {
        "tld": g["gTLD"].lower(),
        "unicode": g["uLabel"],
        "operator": g["registryOperator"],
        "operator_country": g["registryOperatorCountryCode"],
        "application_id": g["applicationId"],
        "contract_signed": g["dateOfContractSignature"],
        "contract_terminated": g["contractTerminated"],
        "delegated": g["delegationDate"],
        "removed": g["removalDate"],
        "brand": g["specification13"],
        "third_level_registration": g["thirdOrLowerLevelRegistration"],
    }


def run_reports(
    fetcher: Fetcher, gtlds: list[dict], month: str | None = None, limit: int | None = None
) -> None:
    """Fetch one month of registry report totals, then write ``icann-registrations.json``.

    ``month`` is ``YYYY-MM``; by default the newest month ICANN has published. Covers every
    gTLD that is delegated and not removed. With ``fetcher.refresh``, reports marked missing
    are asked for again right away instead of after a week. ``limit`` caps the number of
    downloads (testing).
    """
    cache = read_json(TOTALS_CACHE, {})
    if month is None:
        month = latest_month(fetcher, cache)
    log.info("ICANN reports: month %s", month)
    totals = cache.setdefault(month, {})

    active = [
        g["tld"]
        for g in gtlds
        if g["delegated"] and not g["removed"] and not g["contract_terminated"]
    ]
    todo = [t for t in active if _needs_fetch(totals.get(t), retry_missing=fetcher.refresh)]
    if limit is not None:
        todo = todo[:limit]
    log.info(
        "ICANN reports: %d active gTLDs, %d to fetch (~%.0f min)",
        len(active),
        len(todo),
        len(todo) * 10 / 60,
    )

    try:
        for i, tld in enumerate(todo, 1):
            url = REPORT_URL.format(tld=tld, yyyymm=month.replace("-", ""))
            try:
                totals[tld] = parse_report(fetcher.get_bytes(url).decode("utf-8-sig"))
            except NotFound:
                totals[tld] = {"missing": date.today().isoformat()}
            except ValueError as e:
                log.warning("ICANN reports: .%s: %s", tld, e)
                totals[tld] = {"missing": date.today().isoformat()}
            if i % SAVE_EVERY == 0:
                write_json(TOTALS_CACHE, cache)
                log.info("ICANN reports: %d/%d", i, len(todo))
    finally:
        write_json(TOTALS_CACHE, cache)

    write_registrations(cache, active)


def write_registrations(cache: dict, active: list[str]) -> None:
    """Write ``icann-registrations.json`` from the totals cache.

    ``tlds`` holds the full totals of the newest *complete* month (every active gTLD fetched),
    so an interrupted run of a newer month never replaces good data with partial data.
    ``history`` holds ``total_domains`` per TLD for every other cached month, which gives
    growth over time (e.g. ``--month`` a year back for year-over-year change).
    """
    complete = [m for m, totals in cache.items() if all(t in totals for t in active)]
    if not complete:
        log.warning("ICANN reports: no complete month cached yet, nothing written")
        return
    month = max(complete)
    totals = cache[month]
    found = {t: totals[t] for t in active if "missing" not in totals[t]}
    missing = sorted(t for t in active if "missing" in totals[t])
    history = {
        m: {t: v["total_domains"] for t, v in sorted(other.items()) if "total_domains" in v}
        for m, other in sorted(cache.items())
        if m != month
    }
    write_json(
        REGISTRATIONS_OUT,
        {
            "source": {"name": "ICANN monthly registry reports", "url": REPORT_URL},
            "month": month,
            "as_of": month_end(month),
            "tlds": found,
            "missing": missing,
            "history": history,
        },
    )
    log.info(
        "ICANN reports: %s has %d with totals, %d not published; %d other month(s) in "
        "history; wrote %s",
        month,
        len(found),
        len(missing),
        len(history),
        REGISTRATIONS_OUT,
    )


def parse_report(text: str) -> dict:
    """Parse a transactions report CSV into totals for the TLD.

    Returns ``total_domains`` (registered names at month end), ``registrars`` (registrars
    holding at least one name), and the month's ``adds``, ``renews`` and ``deletes``.
    """
    rows = list(csv.DictReader(io.StringIO(text)))
    # Most registries write "Totals", Verisign's files "TOTALS".
    total = next((r for r in rows if (r.get("registrar-name") or "").lower() == "totals"), None)
    if total is None:
        raise ValueError("no Totals row")

    def num(row: dict, key: str) -> int:
        value = (row.get(key) or "").strip()
        return int(value) if value.isdigit() else 0

    def sum_cols(prefix: str) -> int:
        return sum(num(total, k) for k in total if k and k.startswith(prefix))

    return {
        "total_domains": num(total, "total-domains"),
        "registrars": sum(1 for r in rows if r is not total and num(r, "total-domains") > 0),
        "adds": sum_cols("net-adds-"),
        "renews": sum_cols("net-renews-"),
        "deletes": num(total, "deleted-domains-grace") + num(total, "deleted-domains-nograce"),
    }


def latest_month(fetcher: Fetcher, cache: dict) -> str:
    """Return the newest month (``YYYY-MM``) for which ICANN has published reports.

    Probes :data:`PROBE_TLD`, starting two months back (reports appear ~3 months late).
    """
    today = datetime.now(UTC).date()
    for back in range(2, 8):
        month = _shift_month(today, -back)
        if "total_domains" in cache.get(month, {}).get(PROBE_TLD, {}):
            return month
        url = REPORT_URL.format(tld=PROBE_TLD, yyyymm=month.replace("-", ""))
        try:
            cache.setdefault(month, {})[PROBE_TLD] = parse_report(
                fetcher.get_bytes(url).decode("utf-8-sig")
            )
            return month
        except NotFound:
            log.info("ICANN reports: %s not published yet", month)
    raise RuntimeError("no ICANN monthly report found in the last 7 months")


def month_end(month: str) -> str:
    """Return the last day of ``YYYY-MM`` as an ISO date (reports count at month end)."""
    y, m = map(int, month.split("-"))
    first_next = date(y + (m == 12), m % 12 + 1, 1)
    return (first_next - timedelta(days=1)).isoformat()


def _shift_month(d: date, months: int) -> str:
    """Return ``YYYY-MM`` of ``d`` shifted by ``months``."""
    index = d.year * 12 + d.month - 1 + months
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def _needs_fetch(entry: dict | None, retry_missing: bool = False) -> bool:
    """Return True if a totals entry is absent, or a "missing" mark due for a retry.

    ``retry_missing`` retries every "missing" mark regardless of its age.
    """
    if entry is None:
        return True
    if "missing" not in entry:
        return False
    age = date.today() - date.fromisoformat(entry["missing"])
    return retry_missing or age >= MISSING_RETRY_AFTER
