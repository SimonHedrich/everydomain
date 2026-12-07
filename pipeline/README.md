# pipeline

Python (uv) project that fetches the raw data and builds the dataset the site reads.

```sh
cd pipeline
uv run everydomain-pipeline
```

Raw downloads go to `../data/raw/` (git-ignored, can be re-fetched); the built dataset goes to
`../data/out/` (committed, so its history doubles as price/size history). What comes from where:
[../docs/data-sources.md](../docs/data-sources.md).
