"""IANA: which TLDs exist and who manages them.

Sources (all fetched politely through :class:`~everydomain_pipeline.fetch.Fetcher`):

- ``tlds-alpha-by-domain.txt`` – the TLDs in the root zone right now, with the zone version;
- the root zone database index – every string IANA lists (active, retired, reserved …) with
  type and manager;
- one root zone database page per TLD – category, manager country, website, WHOIS, RDAP,
  delegation date where IANA has one, last update;
- the RDAP bootstrap file – RDAP base URLs per TLD.

Output: ``data/interim/iana.json``. Contacts (people, phone numbers, e-mail) and street addresses
on the TLD pages are deliberately not copied; only the manager's name and country are kept.
"""

import json
import logging
import re
from datetime import timedelta
from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag

from .fetch import Fetcher, NotFound
from .paths import INTERIM_DIR, RAW_DIR
from .store import write_json

log = logging.getLogger(__name__)

TLD_LIST_URL = "https://data.iana.org/TLD/tlds-alpha-by-domain.txt"
RDAP_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json"
ROOT_DB_URL = "https://www.iana.org/domains/root/db"
ROOT_DB_PAGE_URL = "https://www.iana.org/domains/root/db/{tld}.html"

RAW = RAW_DIR / "iana"
OUT_FILE = INTERIM_DIR / "iana.json"

LIST_MAX_AGE = timedelta(hours=12)
"""The list files change daily at most."""
PAGE_MAX_AGE = timedelta(days=30)
"""TLD pages change rarely; refetching ~1,600 pages monthly is plenty."""

PAGE_FIELDS = (
    "category",
    "transliteration",
    "country_code",
    "manager_country",
    "website",
    "whois",
    "delegated",
    "status_since",
    "reports",
    "iana_updated",
)
"""Keys :func:`parse_root_db_page` adds; set to None for strings without a page."""


def run(fetcher: Fetcher, limit: int | None = None) -> None:
    """Fetch all IANA sources (cached) and write ``data/interim/iana.json``.

    ``limit`` restricts the per-TLD page step to the first N TLDs (for testing).
    """
    tld_list = fetcher.get(TLD_LIST_URL, RAW / "tlds-alpha-by-domain.txt", LIST_MAX_AGE)
    rdap = fetcher.get(RDAP_BOOTSTRAP_URL, RAW / "rdap-dns.json", LIST_MAX_AGE)
    index = fetcher.get(ROOT_DB_URL, RAW / "root-db.html", LIST_MAX_AGE)

    zone_version, in_root_zone = parse_tld_list(tld_list.text())
    rdap_servers, rdap_published = parse_rdap_bootstrap(rdap.text())
    entries = parse_root_db_index(index.text())
    log.info(
        "IANA: %d strings in the root zone database, %d in the root zone",
        len(entries),
        len(in_root_zone),
    )

    missing = in_root_zone - {e["tld"] for e in entries}
    if missing:
        log.warning("IANA: in the root zone but not in the database index: %s", sorted(missing))

    pages_fetched = []
    for i, entry in enumerate(entries[:limit] if limit else entries, 1):
        tld = entry["tld"]
        try:
            page = fetcher.get(
                ROOT_DB_PAGE_URL.format(tld=tld), RAW / "root-db" / f"{tld}.html", PAGE_MAX_AGE
            )
        except NotFound:
            log.warning("IANA: no database page for .%s", tld)
            continue
        page_fields = parse_root_db_page(page.text())
        entry.update({k: v for k, v in page_fields.items() if v is not None})
        pages_fetched.append(page.fetched_at)
        if i % 100 == 0:
            log.info("IANA: %d/%d TLD pages", i, len(entries))

    for entry in entries:
        for key in PAGE_FIELDS:
            entry.setdefault(key, None)
        entry["in_root_zone"] = entry["tld"] in in_root_zone
        entry["rdap"] = rdap_servers.get(entry["tld"], entry.get("rdap", []))

    write_json(
        OUT_FILE,
        {
            "source": {
                "name": "IANA",
                "urls": [TLD_LIST_URL, ROOT_DB_URL, ROOT_DB_PAGE_URL, RDAP_BOOTSTRAP_URL],
            },
            "as_of": {
                "root_zone": zone_version,
                "root_db_index": index.fetched_at.date().isoformat(),
                "root_db_pages_oldest": min(pages_fetched).date().isoformat()
                if pages_fetched
                else None,
                "rdap_bootstrap": rdap_published,
            },
            "tlds": entries,
        },
    )
    log.info("IANA: wrote %s", OUT_FILE)


def parse_tld_list(text: str) -> tuple[str, set[str]]:
    """Parse ``tlds-alpha-by-domain.txt`` into (zone version, set of lowercase A-labels)."""
    lines = text.splitlines()
    m = re.match(r"# Version (\d+)", lines[0])
    if not m:
        raise ValueError(f"unexpected header in TLD list: {lines[0]!r}")
    tlds = {line.strip().lower() for line in lines[1:] if line.strip()}
    return m.group(1), tlds


def parse_rdap_bootstrap(text: str) -> tuple[dict[str, list[str]], str]:
    """Parse the RDAP bootstrap file into ({tld: [base URLs]}, publication timestamp)."""
    data = json.loads(text)
    servers = {}
    for tlds, urls in data["services"]:
        for tld in tlds:
            servers[tld.lower()] = urls
    return servers, data["publication"]


def parse_root_db_index(html: str) -> list[dict]:
    """Parse the root zone database index into one dict per listed string.

    Keys: ``tld`` (A-label), ``label`` (as displayed, Unicode for IDNs), ``status``
    (``active``, ``retired``, ``reserved``, ``eligible`` …), ``type`` (``generic``,
    ``country-code``, ``test``, ``special-use``), ``manager`` (or the purpose for special
    strings), ``script`` (ISO 15924 code).
    """
    soup = BeautifulSoup(html, "html.parser")
    table = soup.find("table", id="ddtable")
    if table is None:
        raise ValueError("root zone database index: table #ddtable not found")
    entries = []
    for row in table.tbody.find_all("tr"):
        cells = row.find_all("td")
        link = cells[0].find("a")
        tld = link["href"].rstrip("/").rsplit("/", 1)[-1].removesuffix(".html").lower()
        entries.append(
            {
                "tld": tld,
                "label": next(link.stripped_strings).lstrip("."),
                "status": _slug(cells[1].get_text(strip=True)),
                "type": _slug(cells[2].get_text(strip=True)),
                "manager": cells[3].get_text(strip=True) or None,
                "script": cells[4].get_text(strip=True) or None,
            }
        )
    if len(entries) < 1000:
        raise ValueError(f"root zone database index: only {len(entries)} rows, layout changed?")
    return entries


def parse_root_db_page(html: str) -> dict:
    """Parse one TLD page of the root zone database.

    Returns the fields that the index lacks: ``category``, ``transliteration``,
    ``country_code`` (ISO 3166-1, IDN ccTLDs), ``manager``, ``manager_country``,
    ``website``, ``whois``, ``rdap``, ``delegated`` (bool), ``status_since`` (date of the
    current delegation state, where IANA has one), ``reports`` (IANA's dated reports on
    the TLD: establishment, delegation, transfers, revocation) and ``iana_updated``.
    Missing fields are None.
    """
    soup = BeautifulSoup(html, "html.parser")
    body = soup.find(id="rzdb-body")
    if body is None:
        raise ValueError("root zone database page: #rzdb-body not found")
    fields: dict[str, Tag] = {}
    for row in body.select("div.row"):
        label = _row_label(row)
        values = row.find_all("div", recursive=False)
        if label and values:
            fields.setdefault(label, values[-1])

    def text(label: str) -> str | None:
        el = fields.get(label)
        value = el.get_text(" ", strip=True) if el else ""
        return None if value in ("", "-") else value

    manager_country = None
    manager_name = None
    if (manager := fields.get("Manager")) is not None:
        if (h2 := manager.find("h2")) is not None:
            manager_name = h2.get_text(strip=True) or None
        if (addr := manager.select_one(".item-content")) is not None:
            lines = [s.strip() for s in addr.stripped_strings]
            manager_country = lines[-1] if lines else None

    status_text = text("Technical Status") or ""
    since = re.search(r"since (\d{4}-\d{2}-\d{2})", status_text)
    reports = []
    if (related := fields.get("Related Information")) is not None:
        for entry in related.select(".report-text"):
            link = entry.find("a")
            when = re.search(r"\((\d{4}-\d{2}-\d{2})\)", entry.get_text())
            reports.append(
                {
                    "title": (link or entry).get_text(" ", strip=True),
                    "date": when.group(1) if when else None,
                    "url": urljoin(ROOT_DB_URL, link["href"]) if link else None,
                }
            )
    rdap = text("RDAP Base URLs")
    return {
        "category": text("Category"),
        "transliteration": text("Transliteration"),
        "country_code": text("Country Code"),
        "manager": manager_name,
        "manager_country": manager_country,
        "website": text("Website"),
        "whois": text("WHOIS Server"),
        "rdap": rdap.split() if rdap else [],
        "delegated": status_text.startswith("Delegated"),
        "status_since": since.group(1) if since else None,
        "reports": reports,
        "iana_updated": text("Last Updated"),
    }


def _row_label(row: Tag) -> str | None:
    """Return the label of one ``div.row`` on a TLD page (e.g. "Category", "Website")."""
    for selector in ("span.tooltip", "div.muted:not(.tld-label)", "div.tld-label"):
        el = row.select_one(selector)
        if el is not None and el.find_parent("div", class_="row") is row:
            return el.get_text(strip=True)
    return None


def _slug(text: str) -> str:
    """Turn a display label such as "Country Code" into ``country-code``."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
