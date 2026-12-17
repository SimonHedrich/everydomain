/**
 * /data/tlds.json – slim per-TLD rows for the overview chart, the explorer and search.
 * Built from data/out/tlds.json at build time; ~1,435 active TLDs.
 */
import type { APIRoute } from "astro";
import { active, operatorByName, registration, renewal } from "../../lib/data";
import type { Row } from "../../lib/rows";

export const GET: APIRoute = () => {
  const rows: Row[] = active.map((t) => ({
    t: t.tld,
    l: t.label,
    k: t.kind,
    o: t.parent,
    os: t.parent ? operatorByName.get(t.parent)?.slug ?? null : null,
    c: t.country?.name ?? null,
    r: t.registrations?.count ?? null,
    re: t.registrations?.source_kind === "aggregator",
    g: t.registrations?.yoy ?? null,
    pr: registration(t) ?? null,
    pn: renewal(t) ?? null,
    pc: t.prices?.cloudflare?.renewal ?? null,
    s: t.popularity?.top_1000000 ?? 0,
    a: t.policy.access,
    d: t.delegated ? Number(t.delegated.slice(0, 4)) : null,
    i: t.idn,
    b: t.backend,
  }));
  return new Response(JSON.stringify(rows), {
    headers: { "content-type": "application/json" },
  });
};
