# Hosting

The site is an Astro project in `site/`, built to static files and served by GitHub Pages at
<https://everydomain.space>. Why GitHub Pages: [decisions.md](decisions.md).

## Deploy

[.github/workflows/pages.yml](../.github/workflows/pages.yml) runs on every push to `main` that
touches `site/`, `data/out/`, `docs/data-flow.html` or the workflow, and on demand (Actions →
Pages → *Run workflow*). It installs with pnpm on Node 24 (`site/.nvmrc`), runs `pnpm build`
and uploads `site/dist/`.

[refresh.yml](../.github/workflows/refresh.yml) re-runs the pipeline every Monday, commits
`data/out/` and `data/history/` when they changed, and dispatches the Pages workflow (pushes
made with the workflow token don't trigger workflows on their own). `data/raw/` persists in
the Actions cache. [ci.yml](../.github/workflows/ci.yml) lints and tests the pipeline and
builds the site on every other branch and pull request.

Locally: `cd site && nvm use && pnpm install && pnpm dev` (or `pnpm build && pnpm preview`).

GitHub settings this relies on:

- Repo → Settings → Pages: Source **GitHub Actions**, custom domain `everydomain.space`,
  **Enforce HTTPS** on. `site/public/CNAME` holds the same name; with an Actions deploy the setting is
  what counts, the file just documents it.
- Account → Settings → Pages: `everydomain.space` is a **verified domain**, so no other GitHub
  account can serve a Pages site on it.

## DNS

Registered at Namecheap; nameservers point to Hetzner DNS (`hydrogen.ns.hetzner.com`,
`oxygen.ns.hetzner.com`, `helium.ns.hetzner.de`), where the zone is edited.

| Name | Type | Value | Purpose |
| --- | --- | --- | --- |
| `@` | A | `185.199.108.153`, `.109.153`, `.110.153`, `.111.153` | GitHub Pages |
| `@` | AAAA | `2606:50c0:8000::153`, `8001::153`, `8002::153`, `8003::153` | GitHub Pages |
| `www` | CNAME | `simonhedrich.github.io.` | GitHub redirects it to the apex |
| `_github-pages-challenge-SimonHedrich` | TXT | verification code from GitHub | domain verification |
| `@` | TXT | `v=spf1 -all` | no mail is ever sent from this domain |
| `_dmarc` | TXT | `v=DMARC1; p=reject;` | receivers reject mail claiming to be from it |
| `@` | MX | `0 .` | null MX: the domain receives no mail |

## Check

```sh
dig +short NS everydomain.space                 # the three Hetzner servers
dig +short A everydomain.space @1.1.1.1         # the four GitHub Pages IPs
curl -sI https://everydomain.space | head -1    # HTTP/2 200
curl -sI https://www.everydomain.space | grep -i location   # → https://everydomain.space/
```

## Gotchas

- **Pages must be switched on before the first deploy**, or the workflow fails at
  `deploy-pages`; re-run it afterwards.
- **GitHub's domain check runs once.** If DNS wasn't ready then, Settings → Pages shows
  "improperly configured (NotServedByPagesError)" even after DNS is fixed – use *Check again*,
  or remove and re-add the custom domain.
- **"Site can't be reached" right after adding records** is usually a resolver that cached the
  earlier "no address" answer: Hetzner's negative TTL is 1 h (last SOA field). Test with
  `dig @1.1.1.1` or mobile data; clear Chrome's cache at `chrome://net-internals/#dns`.
- **HTTPS** can only be enforced once GitHub has issued the certificate, up to an hour after the
  DNS check passes.
