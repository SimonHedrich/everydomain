# everydomain.space

Every domain ending on the internet – .com, .de, .dev, .ai and the other ~1,430 – as an
explorable 3D map. Each ending is a star, sized by how many domains are registered under it and
grouped by the company that runs it. Click one for its owner, prices, restrictions and history;
click a company to see everything it runs.

Status: early. The pipeline fetches the IANA and ICANN data; no site yet – see
[docs/roadmap.md](docs/roadmap.md).

## Why

The facts exist, but scattered over Wikipedia tables, registrar price lists and ICANN reports.
Nothing shows who actually runs which endings (many hide behind shell companies), how big each
one is, or how prices compare – at a glance. Details: [docs/brief.md](docs/brief.md).

## Data

Built from the official sources wherever one exists: IANA's root zone, ICANN's registry
contracts and monthly registry reports. Prices come from registrars' public price lists. Every
number on the site carries its source and date. Full list and limits:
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
| `data/out/` | built dataset the site reads (committed – its history is the price/size history) |
| `docs/` | brief, data sources, decisions, hosting, roadmap |
| `site/` | the website, live at [everydomain.space](https://everydomain.space) (placeholder for now); deploy and DNS: [docs/hosting.md](docs/hosting.md) |

The frontend isn't chosen yet ([docs/decisions.md](docs/decisions.md)).

## License

Code: [MIT](LICENSE). The data belongs to its sources (IANA, ICANN, registrars); see
[docs/data-sources.md](docs/data-sources.md) for their terms.
