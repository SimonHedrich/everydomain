"""Registrar prices: what one year of a domain costs, per TLD.

Registries sell at wholesale prices that are mostly confidential; each registrar then sets its
own retail price, so there is no single "price" of a TLD. This step collects two public,
machine-readable price lists that bracket the market:

- **Porkbun** – a large registrar with a public pricing API (no key needed): registration,
  renewal and transfer prices for ~900 TLDs. Used as the reference retail price.
- **Cloudflare Registrar** – sells at cost (wholesale + ICANN fee, no markup), so its price is
  close to the floor any registrar can offer. Cloudflare has no public price API; the list
  comes from cfdomainpricing.com, an MIT-licensed community mirror updated daily.

Other registrars (Namecheap, Spaceship, NameSilo) block automated access to their price pages;
see ``docs/decisions.md``.

Output: ``data/interim/prices.json`` – ``{"registrars": {name: {tld: {...}}}}``, prices in USD.
"""

import json
import logging
from datetime import UTC, datetime, timedelta

from .fetch import Fetcher
from .paths import INTERIM_DIR, RAW_DIR
from .store import write_json

log = logging.getLogger(__name__)

PORKBUN_URL = "https://api.porkbun.com/api/json/v3/pricing/get"
CLOUDFLARE_URL = "https://cfdomainpricing.com/prices.json"

RAW = RAW_DIR / "prices"
OUT = INTERIM_DIR / "prices.json"
MAX_AGE = timedelta(hours=20)


def run(fetcher: Fetcher) -> None:
    """Fetch both price lists (cached for a day) and write ``data/interim/prices.json``."""
    porkbun = fetcher.get(PORKBUN_URL, RAW / "porkbun.json", MAX_AGE)
    cloudflare = fetcher.get(CLOUDFLARE_URL, RAW / "cloudflare.json", MAX_AGE)
    registrars = {
        "porkbun": {
            "name": "Porkbun",
            "url": PORKBUN_URL,
            "as_of": porkbun.fetched_at.date().isoformat(),
            "prices": parse_porkbun(porkbun.text()),
        },
        "cloudflare": {
            "name": "Cloudflare Registrar (at cost)",
            "url": CLOUDFLARE_URL,
            "as_of": _cloudflare_as_of(cloudflare.text(), cloudflare.fetched_at),
            "prices": parse_cloudflare(cloudflare.text()),
        },
    }
    write_json(
        OUT,
        {
            "source": {"name": "Registrar price lists", "urls": [PORKBUN_URL, CLOUDFLARE_URL]},
            "as_of": max(r["as_of"] for r in registrars.values()),
            "currency": "USD",
            "registrars": registrars,
        },
    )
    log.info(
        "Prices: Porkbun %d TLDs, Cloudflare %d TLDs, wrote %s",
        len(registrars["porkbun"]["prices"]),
        len(registrars["cloudflare"]["prices"]),
        OUT,
    )


def parse_porkbun(text: str) -> dict[str, dict]:
    """Parse Porkbun's pricing response into ``{tld: {registration, renewal, transfer}}``.

    Only top-level entries are kept (Porkbun also lists second-level zones such as
    ``co.uk``). Prices are strings with thousands separators ("2,060.25") in the API.
    """
    data = json.loads(text)
    if data.get("status") != "SUCCESS":
        raise ValueError(f"Porkbun pricing: status {data.get('status')!r}")
    out = {}
    for tld, p in data["pricing"].items():
        tld = tld.lower()
        if "." in tld:
            continue
        prices = {k: _money(p.get(k)) for k in ("registration", "renewal", "transfer")}
        if prices := {k: v for k, v in prices.items() if v is not None}:
            out[tld] = prices
    return out


def parse_cloudflare(text: str) -> dict[str, dict]:
    """Parse the Cloudflare at-cost list into ``{tld: {registration, renewal}}``."""
    out = {}
    for tld, p in json.loads(text).items():
        tld = tld.lower().lstrip(".")
        if "." in tld:
            continue
        prices = {k: _money(p.get(k)) for k in ("registration", "renewal")}
        if prices := {k: v for k, v in prices.items() if v is not None}:
            out[tld] = prices
    return out


def _cloudflare_as_of(text: str, fetched_at: datetime) -> str:
    """Return the newest ``updatedAt`` in the mirror, falling back to the fetch date."""
    dates = [p.get("updatedAt") for p in json.loads(text).values() if p.get("updatedAt")]
    return max(dates) if dates else fetched_at.astimezone(UTC).date().isoformat()


def _money(value) -> float | None:
    """Convert ``"2,060.25"``, ``45`` or ``None`` to a float rounded to cents (or ``None``).

    A price of 0 means "not sold" in Porkbun's list (e.g. .dot, a closed brand TLD), so it
    becomes ``None`` too.
    """
    if value is None or value == "":
        return None
    price = round(float(str(value).replace(",", "")), 2)
    return price if price > 0 else None
