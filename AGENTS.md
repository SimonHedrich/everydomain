# AGENTS.md

Instructions for LLM agents (and humans) working on everydomain.space – an explorable 3D map
of every top-level domain.

## Start here

1. [docs/brief.md](docs/brief.md) – goal, concept, principles.
2. [docs/decisions.md](docs/decisions.md) – stack and reasoning, open decisions. Don't reopen
   a decision without a concrete new reason; if one changes, update that file.
3. [docs/data-sources.md](docs/data-sources.md) – where each field comes from, volumes,
   caveats; [docs/sourcing.md](docs/sourcing.md) – exact URLs and field mapping.
4. [docs/hosting.md](docs/hosting.md) – deploy, DNS records, checks.
5. [docs/roadmap.md](docs/roadmap.md) – what's next.
6. [PRODUCT.md](PRODUCT.md) – audience and principles; [docs/data-flow.html](docs/data-flow.html)
   – the pipeline as a diagram (served at `/data-flow/`, update it when a step or source
   changes).

## Rules

- **Public repo.** No secrets, tokens, personal data or raw third-party dumps in git. API
  tokens go in `.env` (git-ignored). Check the staged diff before every commit.
- **Data:** official sources first. Every value in `data/out/` carries a source and an
  as-of date. Raw downloads go to `data/raw/` (ignored). Fetch politely: sequential requests,
  a pause between them, a descriptive User-Agent, cache before re-fetching.
- **Pipeline:** Python in `pipeline/` (uv). Paths relative to the script (`Path(__file__)`),
  not the working directory. Every module and public function gets a docstring.
- **Site:** Astro in `site/` (Node 24 via `nvm use`, pnpm). Pages read `data/out/` at build
  time through `src/lib/data.ts`; islands fetch `/data/tlds.json` (format in `src/lib/rows.ts`).
  Colours and fonts are tokens in `src/styles/global.css` – reuse them, don't add new ones.
- **Docs:** current state only (git has the history). A change to a decision, source or step
  updates the matching file in `docs/` in the same commit; remove finished roadmap items.

## Git

- **Messages:** conventional and imperative – `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`,
  `data:` (refreshed `data/out/`) + short lowercase summary, e.g. `feat: add ICANN report
  fetcher`.
- **Stage paths explicitly** – never `git add -A` / `git add .`.
- `git pull --ff-only` before committing; never force-push shared history.
