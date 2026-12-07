# Brief

## Goal

One place to explore all top-level domains (TLDs) visually: who runs them, what they cost, how
big they are, who may register them. Fun to browse first, useful second.

## What already exists

The data is out there, spread over many sites, all of them tables. None combines it into one
explorable view or shows the operator → TLD network.

| Site | Has | Lacks |
| --- | --- | --- |
| [tld-list.com](https://tld-list.com/) | Prices for ~3,000 TLDs across ~57 registrars | Operators, sizes, any visual |
| [domaindetails.com/registries](https://domaindetails.com/registries) | Operators → their TLDs, restrictions, average price | Plain directory; legal entities, no parent companies |
| [instantdomainsearch.com statistics](https://instantdomainsearch.com/domain-extensions/statistics) | Daily zone-file counts for 953 TLDs, growth | No ccTLDs like .ai/.io, no operators |
| ntldstats.com | New gTLD volumes, registrars, parking rate | New gTLDs only |
| [domainnamestat.com](https://domainnamestat.com/statistics/tld/) | Registered domains per TLD | Tables, pie charts |
| [Cloudflare Radar](https://radar.cloudflare.com/tlds) | Popularity per TLD (DNS magnitude), manager | No prices, no counts |
| [DNIB](https://www.dnib.com/) (Verisign) | Quarterly totals | Aggregates and top 10s only |

## Concept

- **Galaxy (3D):** each TLD a star, size = registrations on a **log scale** (otherwise .com
  dwarfs everything), colour = type (generic, country, brand, sponsored). TLDs cluster around
  their parent company; country endings form their own region.
- **Click a TLD** → side panel: operator and parent company, country, created, restrictions,
  registrations, first-year and renewal price, popularity, a short fun fact.
- **Click a company** → its TLDs light up, the rest dims; sortable list.
- **Morph:** the same stars rearrange into a chart – price vs. registrations. Shows at a
  glance who charges a lot for little use.
- **Table view** with filters and sorting: same data, for phones, accessibility and search
  engines.
- **One static page per TLD and per company** (~1,450 + ~300) for search engines.

## Principles

- **Official sources first;** every number shows its source and date.
- **Always show the renewal price,** not only the first-year teaser.
- **Static site, no backend.** The whole dataset is ~1 MB.
- **Respect the sources:** polite request rates, no republishing of zone-file contents.

## Facts that make it interesting (Dec 2026)

- 1,435 TLDs in the root zone; 369 brand TLDs (`.google`, closed to the public); 140 removed.
- Operators hide behind shell companies: "Binky Moon", "Dog Beach" and "Registry Services LLC"
  are all Identity Digital, which runs ~300 TLDs of its own.
- Prices (Porkbun) from $1.03 (.asia first year) to $2,575/yr (.sexy); median renewal $22.
- ~412 M domains in total, ~168 M of them .com. .ai passed 1 M domains in Jan 2026.
- ICANN's 2026 round got 1,616 applications for new TLDs; they arrive from ~2027/28.
