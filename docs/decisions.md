# Decisions

- **Name and domain: everydomain.space.** "Domain" is a word everyone knows ("TLD" is
  jargon); "every" says the site shows all of them; `.space` fits the galaxy view.
- **Code on GitHub, public, MIT.** Anyone can read how the data is built and reuse it; MIT is
  the least friction for that.
- **Pipeline in Python with uv.** Fetching and parsing CSV/JSON/HTML is Python's home turf; uv
  keeps it reproducible (`pipeline/uv.lock`).
- **Static site, no backend.** The dataset is ~1 MB, so it ships with the site; nothing to run
  or secure. Rebuilt by a scheduled job.
- **Built dataset committed to git.** Its history becomes price and size history for free.
- **Source data not committed** – neither raw downloads (`data/raw/`) nor the per-source
  parsed files (`data/interim/`). All of it is public and re-fetchable with the pipeline, and
  it's big (ICANN reports ~100 MB/month). Only the merged dataset in `data/out/` goes in git.
- **Hosting: GitHub Pages**, deployed by GitHub Actions from `site/`
  ([.github/workflows/pages.yml](../.github/workflows/pages.yml)). Free, HTTPS included, the
  deploy sits next to the code. DNS stays at Hetzner (domain registered at Namecheap): A/AAAA
  for `@` → GitHub Pages, `www` → CNAME `simonhedrich.github.io`.

## Open

- **Frontend:** Astro with one interactive island for the 3D view, or SvelteKit prerendered.
  Decide after the data spike. Candidate for the 3D graph:
  [3d-force-graph](https://github.com/vasturiano/3d-force-graph) (Three.js).
