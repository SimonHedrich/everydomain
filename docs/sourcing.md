# How the data is sourced

Step by step: which URL the pipeline requests, what it takes from the response, and which
field that becomes. Every link opens in a browser, so you can check any value by hand. The
overview of sources and their limits is in [data-sources.md](data-sources.md); how to run the
pipeline is in [pipeline/README.md](../pipeline/README.md).

Placeholders: `<tld>` is the TLD in lowercase ASCII form (A-label), e.g. `de`, `xyz` or
`xn--p1ai` for `.рф`. `<YYYYMM>` is a report month, e.g. `202608`.

## IANA → `data/interim/iana.json`

IANA runs the root zone, so it is the authority on which TLDs exist and who manages them.

### 1. Which TLDs are in the root zone

<https://data.iana.org/TLD/tlds-alpha-by-domain.txt>

A plain list with one TLD per line. The first line holds the root zone version, e.g.
`# Version 2026120700`.

| Taken | Becomes |
| --- | --- |
| header version | `as_of.root_zone` |
| each line, lowercased | `in_root_zone: true` for that TLD |

### 2. Every string IANA lists

<https://www.iana.org/domains/root/db>

This is the table you see on the page: 1,603 rows. Besides the TLDs in the root zone it
includes retired, reserved and eligible strings.

| Column on the page | Becomes |
| --- | --- |
| TLD (link target, e.g. `/domains/root/db/xn--p1ai`) | `tld` |
| TLD (displayed text, e.g. `.рф`) | `label` |
| Status | `status` (`active`, `retired`, `reserved`, `eligible`) |
| Type | `type` (`generic`, `country-code`, `test`, `special-use`) |
| TLD Manager / Purpose | `manager` |
| Script | `script` (ISO 15924 code) |

### 3. One page per TLD

`https://www.iana.org/domains/root/db/<tld>.html`. Examples:
[.de](https://www.iana.org/domains/root/db/de.html),
[.рф](https://www.iana.org/domains/root/db/xn--p1ai.html),
[.museum](https://www.iana.org/domains/root/db/museum.html),
[.abarth](https://www.iana.org/domains/root/db/abarth.html) (retired).

| Section on the page | Becomes |
| --- | --- |
| String Information → Category | `category`, e.g. "Country-code top-level domain" |
| String Information → Transliteration (IDNs only) | `transliteration` |
| String Information → Country Code (IDN ccTLDs only) | `country_code` |
| Manager → name | `manager` |
| Manager → last line of the address | `manager_country` |
| Additional Information → Website, WHOIS Server, RDAP Base URLs | `website`, `whois`, `rdap` |
| Technical Status → "Delegated" / "Not delegated", "since YYYY-MM-DD" | `delegated`, `status_since` |
| Related Information → each report with its date and link | `reports[]` (`title`, `date`, `url`) |
| Last Updated | `iana_updated` |

**Not taken:** contacts (people, e-mail addresses, phone numbers), the rest of the street
address, name servers and DNSSEC records.

### 4. RDAP servers

<https://data.iana.org/rdap/dns.json>

This is IANA's RDAP bootstrap file, which maps TLDs to RDAP base URLs. `rdap` comes from here
when the TLD is listed; otherwise it comes from the TLD page (step 3). The file's
`publication` value becomes `as_of.rdap_bootstrap`.

## ICANN → `data/interim/icann-gtlds.json`

ICANN holds the contract with every generic TLD (gTLD), but not with country-code TLDs.

<https://www.icann.org/resources/registries/gtlds/v2/gtlds.json>

One JSON file with every gTLD that has, or had, a registry agreement: 1,276 entries. Its
`updatedOn` becomes `as_of`. Human-readable pages with the same data:
[registry agreements](https://www.icann.org/en/registry-agreements) (one page per TLD, e.g.
[.xyz](https://www.icann.org/en/registry-agreements/details/xyz)) and
[delegated strings](https://newgtlds.icann.org/en/program-status/delegated-strings).

| Key in `gtlds.json` | Becomes |
| --- | --- |
| `gTLD` | `tld` |
| `uLabel` | `unicode` |
| `registryOperator` | `operator` |
| `registryOperatorCountryCode` | `operator_country` (empty for every gTLD as of Dec 2026; IANA's `manager_country` has it) |
| `applicationId` | `application_id` |
| `dateOfContractSignature` | `contract_signed` |
| `contractTerminated` | `contract_terminated` |
| `delegationDate` | `delegated` |
| `removalDate` | `removed` |
| `specification13` (brand TLD) | `brand` (null for 157 gTLDs, mostly removed ones) |
| `thirdOrLowerLevelRegistration` | `third_level_registration` |

## ICANN → `data/interim/icann-registrations.json`

Every gTLD registry reports its numbers to ICANN each month. ICANN publishes the reports
about three months later. Overview page:
[Monthly Registry Reports](https://www.icann.org/resources/pages/registry-reports).

`https://www.icann.org/sites/default/files/mrr/<tld>/<tld>-transactions-<YYYYMM>-en.csv`

Each file is a CSV download with one row per registrar plus a `Totals` row (`TOTALS` in
Verisign's files, e.g. .name). Examples for
August 2026:
[.xyz](https://www.icann.org/sites/default/files/mrr/xyz/xyz-transactions-202608-en.csv),
[.com](https://www.icann.org/sites/default/files/mrr/com/com-transactions-202608-en.csv),
[.google](https://www.icann.org/sites/default/files/mrr/google/google-transactions-202608-en.csv).
A month that isn't published yet redirects to an error page instead of downloading.

The pipeline requests one file for every gTLD in `gtlds.json` that is delegated, not
removed and not terminated (~1,100). It picks the newest month for which the `.xyz` report
exists.

| Taken from the CSV | Becomes |
| --- | --- |
| `Totals` row, `total-domains` | `total_domains` (registered names at month end) |
| registrar rows with `total-domains` > 0, counted | `registrars` |
| `Totals` row, sum of `net-adds-1-yr` … `net-adds-10-yr` | `adds` |
| `Totals` row, sum of `net-renews-1-yr` … `net-renews-10-yr` | `renews` |
| `Totals` row, `deleted-domains-grace` + `deleted-domains-nograce` | `deletes` |

`month` is the newest month fetched for every active gTLD, and `as_of` is its last day.
`missing` lists the TLDs with no published report for that month. Totals of every fetched
month are kept in `data/history/icann-mrr-totals.json`; `history` carries the other months'
`total_domains`, from which the build computes year-over-year growth. Fetch an older month
with `uv run everydomain-pipeline reports --month 2025-08`.

## Prices → `data/interim/prices.json`

| URL | Taken | Becomes |
| --- | --- | --- |
| `POST https://api.porkbun.com/api/json/v3/pricing/get` | `pricing.<tld>.registration/renewal/transfer` (strings like `"2,060.25"`), top-level TLDs only, 0 dropped | `registrars.porkbun.prices.<tld>` |
| <https://cfdomainpricing.com/prices.json> | `<tld>.registration/renewal`, newest `updatedAt` | `registrars.cloudflare.prices.<tld>`, `as_of` |

Check by hand: Porkbun's [price page](https://porkbun.com/products/domains), Cloudflare's
registrar dashboard (account needed).

## Tranco → `data/interim/tranco.json`

1. <https://tranco-list.eu/api/lists/date/latest> → `list_id`, `created_on` (`as_of`).
2. `https://tranco-list.eu/download/<list_id>/1000000` → CSV `rank,domain`. The TLD is the last
   label of each domain; counts per tier and the first three rows per TLD are kept.

## Names → `data/interim/names.json`

For each word in `data/manual/names.txt` and each of the 60 TLDs with the most Tranco entries:

1. `GET <rdap server from dns.json>domain/<word>.<tld>` – 404: no registration; 200: the record's
   `registration` event and the registrar (`vcardArray` `fn`, `publicIds` IANA ID).
2. NS query for the name (system resolver). Marketplace or parking nameservers mark it for
   sale / parked (lists in `names.py`).

Check by hand: `curl https://rdap.verisign.com/com/v1/domain/money.com`,
`dig NS money.com`.

## Build → `data/out/`

Offline merge in `pipeline/src/everydomain_pipeline/build.py`: joins everything by TLD, adds
the curated tables from `data/manual/`, and writes `tlds.json` (one record per IANA string),
`operators.json`, `names.json`, `sales.json` and `meta.json` (sources with `as_of`, totals).

## Checking a value yourself

1. Find the TLD in the file under `data/interim/`.
2. Open the matching link above with `<tld>` filled in: the IANA page for manager, country
   and dates, the ICANN agreement page for operator and brand status, the CSV for
   registrations.
3. In the CSV, the last row (`Totals`) holds `total-domains`.

Values can differ for a while when a source changed after the pipeline last fetched it. The
`as_of` fields in each file say when that was.
