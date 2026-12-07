# pipeline

Python (uv) project that fetches the raw data and builds the dataset the site reads.

The source data isn't in git – it's all public, so fetch it yourself with the commands below
(needs [uv](https://docs.astral.sh/uv/)). A first full run takes about three hours, almost all
of it ICANN's monthly reports; `uv run everydomain-pipeline iana icann` alone is done in ~30
minutes.

```sh
cd pipeline
uv run everydomain-pipeline              # all steps
uv run everydomain-pipeline iana icann   # only some steps
uv run everydomain-pipeline --help
uv run pytest                            # parser tests
uvx ruff check . && uvx ruff format .    # lint and format
```

Safe to re-run at any time: every download is cached in `../data/raw/` and only fetched again
when it is stale, so a second run right after the first sends almost no requests. Use
`--refresh` to revalidate everything regardless of age.

## Steps

| Step | Fetches | Writes | Duration |
| --- | --- | --- | --- |
| `iana` | IANA TLD list, root zone database index and one page per TLD (~1,600), RDAP bootstrap | `data/interim/iana.json` | ~30 min when pages are stale (monthly), seconds otherwise |
| `icann` | ICANN `gtlds.json` | `data/interim/icann-gtlds.json` | seconds |
| `reports` | ICANN monthly registry reports for every active gTLD (~1,100), newest published month (or `--month YYYY-MM`) | `data/interim/icann-registrations.json` | ~3 h per new month (ICANN asks for 10 s between requests), seconds once the month is complete |

`reports` keeps only per-TLD totals, cached in `data/raw/icann/mrr-totals.json`; the CSVs
themselves aren't stored. An interrupted run (Ctrl-C, kill) resumes where it stopped. Reports
missing on ICANN's side are asked for again after a week, or right away with `--refresh`.

## Politeness

One request at a time, at least 1 s between requests per host (10 s for icann.org, as its
`robots.txt` asks), a User-Agent that names the project, conditional requests where the server
supports them, and retries with backoff on errors.

## Output

| Path | What | In git |
| --- | --- | --- |
| `data/raw/` | downloads as received, plus fetch metadata (cache) | no |
| `data/interim/` | each source parsed into clean JSON (the files in the table above) | no |
| `data/out/` | the merged dataset the site reads (not built yet) | yes |

Every file in `data/interim/` and `data/out/` carries `source` (URLs) and `as_of` (date or version of the data).
Files are written with sorted keys and fixed indentation, so unchanged data gives an
unchanged file. What comes from where: [../docs/data-sources.md](../docs/data-sources.md).
