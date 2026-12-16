# Data sources

Step-by-step walkthrough with clickable links for every URL and field:
[sourcing.md](sourcing.md).

## Ground truth

Third-party TLD sites all copy from these, with their own lag and errors.

- **Which TLDs exist, who manages each:** IANA root zone.
- **gTLD operator and contract terms:** ICANN registry agreements (brand = Specification 13,
  community = Specification 12). ccTLDs have no ICANN contract; the registry is the only source.
- **Registered domains:** the registry. For gTLDs published through ICANN's monthly reports;
  for ccTLDs only if the registry publishes statistics.
- **Wholesale price:** the registry's registry–registrar agreement, mostly confidential.
  Public only where ICANN caps it (.com, .net, .org) or the registry publishes a price list.
- **Retail price:** each registrar sets its own; there is no single "price".
- **No ground truth at all:** visitors per TLD, aftermarket sales, restriction categories
  (prose policies that someone has to classify).

## Sources per field

| Field | Source | Refresh |
| --- | --- | --- |
| List of all TLDs | [IANA tlds-alpha-by-domain.txt](https://data.iana.org/TLD/tlds-alpha-by-domain.txt) | daily |
| Every string IANA lists (incl. retired, reserved), status, type, manager, script | [IANA root zone database](https://www.iana.org/domains/root/db) index | daily |
| Category, manager country, website, WHOIS, delegation state and its date, IANA reports (establishment, delegation, transfer, revocation, with dates) | IANA root zone database pages (`/domains/root/db/<tld>.html`) | monthly |
| gTLD operator, contract and delegation date, brand flag, removal, IDN (`uLabel`) | [ICANN gtlds.json](https://www.icann.org/resources/registries/gtlds/v2/gtlds.json) | daily |
| RDAP server per TLD | [IANA RDAP bootstrap](https://data.iana.org/rdap/dns.json) | daily |
| Parent company of each operator | curated `data/manual/operators.csv` (shell entities → parent, one source per row); other managers stand alone, spelling variants merged | by hand |
| Registry back-end | host of the TLD's RDAP server, named via `data/manual/backends.csv` | daily |
| Registrations per gTLD | ICANN monthly registry reports: `https://www.icann.org/sites/default/files/mrr/<tld>/<tld>-transactions-YYYYMM-en.csv`, row `Totals`: `total-domains`, plus the month's adds, renews, deletes and the number of registrars holding names. Published ~3 months late; a missing month redirects instead of returning 404. | monthly |
| Registrations per ccTLD | registry statistics pages and press releases, curated in `data/manual/cctld-registrations.csv` (78 TLDs; aggregator figures flagged `source_kind=aggregator`) | quarterly, by hand |
| Growth | ICANN totals of the same month a year earlier, kept in `data/history/` | monthly |
| Default prices | [Porkbun pricing API](https://porkbun.com/llms/pricing) `GET https://api.porkbun.com/api/json/v3/pricing/get` – no key, ~820 TLDs at top level; [Cloudflare Registrar](https://www.cloudflare.com/products/registrar/) at-cost prices via the MIT mirror `https://cfdomainpricing.com/prices.json` (~410 TLDs) | daily |
| Popularity | entries per TLD in the [Tranco](https://tranco-list.eu/) top 1M (top 1k/10k/100k/1M, best-ranked three). Cloudflare Radar not used (token, relative score only). | weekly |
| Availability of sought-after names | registry RDAP (`<rdap>/domain/<name>`) + NS lookup, 24 words (`data/manual/names.txt`) × the 60 open TLDs with the most Tranco entries | monthly |
| Record sales | curated `data/manual/record-sales.csv` (press releases, filings, trade press) | by hand |
| Restrictions | brand flag from ICANN; legacy restricted TLDs fixed in `build.py`; ccTLDs from `data/manual/cctld-policies.csv` (100 TLDs, classified by hand) | by hand |
| IDN / script | `xn--` prefix, `uLabel` | daily |

Optional later: ICANN [CZDS](https://www.icann.org/resources/registries/czds) zone files for
daily counts (approval per registry; terms forbid republishing contents, counts only).

## Volume (measured Dec 2026)

| Source | Size |
| --- | --- |
| IANA TLD list | 10 KB |
| ICANN gtlds.json | 560 KB |
| IANA root DB pages | ~13 KB × 1,435 ≈ 19 MB |
| ICANN transaction reports, one month | ≈ 100 MB for 1,114 active gTLDs (1 KB for a brand TLD, ~300 KB for TLDs that list every registrar, 345 KB for .com) |
| ICANN reports, full history since 2014 | ~170,000 files, ~10 GB – fetch once, slowly, keep only totals |
| Built dataset | ~1 MB JSON, ~150 KB gzipped |

None of the source data is committed: it's public, and anyone can fetch it with the pipeline
([pipeline/README.md](../pipeline/README.md)). Downloads stay in the git-ignored `data/raw/`
as a fetch cache; ICANN report CSVs aren't stored at all, only their totals. Only the merged
dataset in `data/out/` is committed.

## Parsed files (`data/interim/`, git-ignored)

| File | Content |
| --- | --- |
| `iana.json` | every string in the IANA root zone database with the fields above |
| `icann-gtlds.json` | every gTLD in ICANN's `gtlds.json`, renamed to snake case |
| `icann-registrations.json` | totals per active gTLD for the newest complete report month; `missing` lists TLDs ICANN has no report for; `history` holds `total_domains` of every other cached month |
| `prices.json` | per registrar: first-year, renewal, transfer in USD |
| `tranco.json` | per TLD: entries in the top 1k … 1M, best three domains |
| `names.json` | per name: status, which checks support it, registrar, registration date, nameservers |

## Committed data

| Path | Content |
| --- | --- |
| `data/out/` | `tlds.json`, `operators.json`, `names.json`, `sales.json`, `meta.json` – the dataset the site reads |
| `data/history/icann-mrr-totals.json` | ICANN totals per month and gTLD |
| `data/manual/` | curated CSVs, one source URL per row |

How they connect: [data-flow.html](data-flow.html) (also at <https://everydomain.space/data-flow/>).


## Caveats

- **Default price ≠ premium price.** Registries charge much more for short or dictionary
  names, and RDAP reports reserved names as unregistered.
- **Operators change.** TLDs get sold and reassigned; refresh the parent mapping regularly.
- **Prices are USD** from the APIs; convert with a dated rate. Porkbun lists unsold TLDs at
  0 – those are dropped.
- **"Not registered" isn't "buyable".** Registries answer RDAP 404 for reserved and premium
  names; the site says so next to every such result.
- **Tranco favours spam-heavy TLDs** a little (.casino has 1,225 entries for 111k domains);
  ratios are shown only for TLDs with 100k+ registrations.
- **ccTLD dates differ** – each registry publishes when it likes; every figure shows its own
  date, and aggregator estimates are marked.
- **Be polite:** one request at a time with a pause, a descriptive User-Agent, cache everything.
  icann.org's `robots.txt` asks for a 10 s crawl delay, so one month of reports takes ~3 h.
- **No creation date for old TLDs.** IANA pages give the date of the current delegation state
  ("Delegated since …") only where IANA has one, mostly for TLDs delegated since ~2000;
  older ccTLDs like .de have none. The dated IANA reports fill some gaps.
- **ICANN's operator country is empty.** `registryOperatorCountryCode` in gtlds.json is null for
  every gTLD; the country comes from the manager address on the IANA page.
- **"Brand" (Specification 13) is a contract clause, not a policy.** A few flagged TLDs are open
  to everyone, e.g. .sbs with 1.2 M domains.
- **IANA pages hold contacts** (names, phone numbers, addresses); the pipeline keeps only the
  manager's organisation name and country.
