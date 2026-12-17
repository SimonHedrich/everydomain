# everydomain.space

Every domain ending on the internet – .com, .de, .dev, .ai and the other ~1,430 – as an
explorable circle chart. Each ending is a circle, sized by registrations, price or top sites and
grouped and coloured by category, operator, registry back-end or who may register. Click one for
its owner, prices, popularity, restrictions and history.

Live at **[everydomain.space](https://everydomain.space)**: the overview chart, a sortable explorer of
every TLD, insights (largest, growth, prices, popularity), country codes on a map, brand and
retired endings, which sought-after names are still free, and a page per TLD and operator.
How the data is built: [docs/data-flow.html](docs/data-flow.html). Next:
[docs/roadmap.md](docs/roadmap.md).

## Why

The facts exist, but scattered over Wikipedia tables, registrar price lists and ICANN reports.
Nothing shows who actually runs which endings (many hide behind shell companies), how big each
one is, or how prices compare – at a glance. Details: [docs/brief.md](docs/brief.md).

## Data

Built from the official sources wherever one exists: IANA's root zone, ICANN's registry
contracts and monthly registry reports, ccTLD registries' own statistics. Prices come from
Porkbun's public API and Cloudflare's at-cost list, popularity from the Tranco top million,
name availability from live RDAP and DNS checks. Every number on the site carries its source
and date. Full list and limits:
[docs/data-sources.md](docs/data-sources.md).

The source data isn't in this repository – it's all public. To fetch it yourself (needs
[uv](https://docs.astral.sh/uv/)):

```sh
cd pipeline
uv run everydomain-pipeline
```

Steps, run times and output files: [pipeline/README.md](pipeline/README.md). Exactly which URL
each value comes from, with links to click through: [docs/sourcing.md](docs/sourcing.md).

## Layout

| Path | What |
| --- | --- |
| `pipeline/` | Python (uv) project: fetches the sources, builds the dataset |
| `data/raw/` | raw downloads (git-ignored, re-fetchable) |
| `data/interim/` | each source parsed into JSON (git-ignored, rebuilt by the pipeline) |
| `data/manual/` | curated tables, one source URL per row (parents, ccTLD counts and rules, record sales) |
| `data/history/` | ICANN totals per month (committed – growth is computed from it) |
| `data/out/` | built dataset the site reads (committed – its history is the price/size history) |
| `docs/` | brief, data sources and flow, decisions, hosting, roadmap |
| `site/` | the website (Astro + React islands), live at [everydomain.space](https://everydomain.space); deploy and DNS: [docs/hosting.md](docs/hosting.md) |
| `PRODUCT.md` | who the site is for and its principles (design context) |

Run the site locally: `cd site && nvm use && pnpm install && pnpm dev`. Why Astro, which
libraries and which look: [docs/decisions.md](docs/decisions.md).

## License

Code: [MIT](LICENSE). The data belongs to its sources (IANA, ICANN, registrars); see
[docs/data-sources.md](docs/data-sources.md) for their terms.
