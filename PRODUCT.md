# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated: Astro (static output, one HTML page per TLD and per operator for search engines)
with React islands only where the page is interactive (3D network, explorer table, charts,
search). Data comes from the committed `data/out/` JSON at build time. Hosted on GitHub Pages
(`docs/hosting.md`). Reasoning in `docs/decisions.md`.

## Users

- **The curious technical visitor** (primary): developers and
  internet-curious people who wonder who runs `.io`, why `.ai` costs so much, how many `.com`
  domains exist. They browse, follow a thread, compare – on a laptop, often from a link.
- **Someone choosing a domain:** compares endings by renewal price, restrictions and
  popularity before registering.
- **Developers reading the code:** judge how the pipeline and the site are built.

## Product Purpose

One place to explore every top-level domain: who operates it (and which company is behind the
shell entities), how many domains it has and how fast it grows, what it costs to register and
renew, how popular it is among real sites, who may register, and which sought-after names are
still free or for sale. Success: a visitor finds a surprising fact within a minute and can
answer a concrete question ("cheapest ccTLD open to foreigners?") without leaving the site.

## Positioning

Existing TLD sites are tables built from one source each. everydomain combines the official
records (IANA root zone, ICANN contracts and monthly registry reports) with registrar prices
and popularity, shows the operator network visually, and documents every number's source
and date in a public, reproducible pipeline.

## Operating Context

Browsed in a desktop browser for exploration; phones must still reach every fact (table and
per-TLD pages). Arrives mostly from shared links. Data refreshes on a schedule; ICANN counts
lag about three months.

## Capabilities and Constraints

- Static site, no backend, no tracking scripts; total data ~1–2 MB.
- Every number shows source and as-of date. Uncertain availability is labelled as such.
- Prices in USD, one year, from Porkbun (retail) and Cloudflare (at cost).

## Brand Commitments

- Name and domain: everydomain.space. "Every" = all of them; ".space" = the galaxy metaphor.
- The placeholder established a dark night-sky look with a warm gold accent (`#f2c46d`) and
  1,435 twinkling stars – one per TLD (owner approved the placeholder).

## Evidence on Hand

Real data only: `data/out/` (IANA, ICANN, Porkbun, Cloudflare, Tranco, RDAP/DNS checks),
`data/manual/` (curated ccTLD statistics, record sales, parent companies, each with source
URL). No testimonials, users or press exist; none may be invented.

## Product Principles

1. Official sources first; every figure carries its source and date.
2. Curiosity first, utility second – but never decoration over data.
3. Honest uncertainty: say "unsure" instead of guessing.
4. Fast and static: the whole site works without a server.
5. The repository is part of the product: readable pipeline, documented decisions.

## Accessibility & Inclusion

Inferred: WCAG 2.2 AA. The 3D view is an enhancement; every fact is also reachable as text
(table, per-TLD pages), keyboard navigable, and motion respects `prefers-reduced-motion`.
