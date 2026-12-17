# Decisions

- **Name and domain: everydomain.space.** "Domain" is a word everyone knows ("TLD" is
  jargon); "every" says the site shows all of them; `.space` suggests room for all of them.
- **Code on GitHub, public, MIT.** Anyone can read how the data is built and reuse it; MIT is
  the least friction for that.
- **Pipeline in Python with uv.** Fetching and parsing CSV/JSON/HTML is Python's home turf; uv
  keeps it reproducible (`pipeline/uv.lock`).
- **Static site, no backend.** The dataset is ~1 MB, so it ships with the site; nothing to run
  or secure. Rebuilt by a scheduled job.
- **Built dataset committed to git.** Its history becomes price and size history for free.
- **Source data not committed** – neither raw downloads (`data/raw/`) nor the per-source
  parsed files (`data/interim/`). All of it is public and re-fetchable with the pipeline, and
  it's big (ICANN reports ~100 MB/month). In git: the merged dataset (`data/out/`), the
  curated tables (`data/manual/`) and the ICANN totals per month (`data/history/`).
- **ICANN totals per month committed** (`data/history/icann-mrr-totals.json`). Growth needs
  the month a year back, a month takes ~3 h to fetch (10 s crawl delay), and the scheduled
  refresh runs without a local cache. Totals only, ~100 KB per month.
- **Three pipeline layers that only talk through files:** fetch (`fetch.py`, polite + cached),
  one parser module per source writing one `data/interim/` file, and an offline `build` that
  merges. Each source can be re-run, tested and replaced alone.
- **Hosting: GitHub Pages**, deployed by GitHub Actions from `site/`. Free, HTTPS included,
  the deploy sits next to the code, and a static site needs nothing more. DNS at Hetzner.
  Setup, records and checks: [hosting.md](hosting.md).

- **Prices: Porkbun API + Cloudflare at cost.** Registries publish no retail prices and most
  wholesale prices are confidential. Porkbun has a public, key-less pricing API (~820 TLDs);
  Cloudflare sells at cost, so its price approximates wholesale + ICANN fee (via the
  MIT-licensed mirror cfdomainpricing.com, ~410 TLDs). Namecheap, Spaceship, NameSilo, INWX and
  tld-list.com block automated access or have no machine-readable list – not scraped around.
  A price of 0 means "not sold".
- **Popularity: Tranco top 1M.** Free, research-grade, combines five providers. Cloudflare Radar
  needs an API token and gives a relative score only.
- **Availability: RDAP + DNS, labelled by evidence.** RDAP 404 alone isn't "free" (registries
  answer the same for reserved and premium names), so a name counts as not registered only
  when it is also absent from DNS. Registrar IANA IDs 9994–9999 = held by the registry.
  Nameservers of Afternic, Dan.com or Sedo = listed for sale; Bodis, ParkingCrew, Above =
  parked. Anything else ambiguous = unsure. Premium prices need registrar API keys – not
  used. Restricted TLDs (.gov, .edu, .mil, .int) are left out of the check; free names in
  TLDs with local-presence rules are flagged as such. Waits longer than 5 min (`Retry-After`) are skipped, not honoured.
- **Curated tables for what has no API** (`data/manual/*.csv`, one source URL per row):
  parent companies, RDAP back-ends, ccTLD counts and policies, record sales. Aggregator
  figures carry `source_kind=aggregator` and show as estimates.
- **"Sponsored" kept as a fixed list.** IANA's 2026 root zone database no longer shows the
  class; the 15 historical sponsored TLDs are a constant in `build.py`.
- **Frontend: Astro, static, React islands only where interactive.** One prerendered page per
  TLD (1,603) and operator (738) for search engines and phones; the overview chart, explorer, search
  and two charts hydrate and fetch a slim `/data/tlds.json` (~200 KB) instead of the 1.6 MB
  dataset. Chosen over SvelteKit for zero-JS pages by default.
- **Overview: a packed circle chart, not a 3D galaxy.** The galaxy looked good but hid the
  figures: star size and position couldn't be read or compared. Circles packed per group
  (d3-hierarchy `packSiblings`) show size at a glance, label the big ones in place, and let the
  same 1,435 circles regroup by category, operator, back-end or access. Area follows the square
  root of the value by default so small TLDs stay visible next to .com; a switch shows true area.
  SVG, not canvas: 1,435 circles are cheap, and CSS transforms animate the regrouping. Detail
  loads per TLD on click (`/data/tld/<tld>.json`).
- **Libraries:** d3-hierarchy + d3-zoom for the overview; Base UI for popovers (info dots),
  toggle groups and the switch; recharts for interactive charts,
  plain HTML bars for rankings (no JS, readable as text); react-virtuoso for the 1,400-row
  table; cmdk for ⌘K search; d3-geo + world-atlas for the map, rendered to SVG at build time.
- **Look: a star catalogue.** Night-sky ground, warm ink, gold only for selection; Instrument
  Serif for names, Instrument Sans for UI, JetBrains Mono for figures, all self-hosted. Kind
  colours validated for colour-vision deficiency; operator and back-end groups use the dataviz
  palette's dark steps (order validated on the page background) and always carry a group label.
- **Node 24** (`site/.nvmrc`); Astro 7 needs ≥ 22.23.
