/**
 * /data/tld/<tld>.json – everything the overview's detail panel shows for one TLD:
 * the full record plus its checked names and record sales. Fetched on click, so the
 * chart itself only loads the slim rows.
 */
import type { APIRoute } from "astro";
import { active, names, operatorByName, sales, type Tld } from "../../../lib/data";

export function getStaticPaths() {
  return active.map((t) => ({ params: { tld: t.tld }, props: { t } }));
}

export const GET: APIRoute = ({ props }) => {
  const t = (props as { t: Tld }).t;
  const op = t.parent ? operatorByName.get(t.parent) : undefined;
  const body = {
    ...t,
    operator: op ? { name: op.name, slug: op.slug, tlds: op.tlds.length } : null,
    names: Object.entries(names.names ?? {})
      .filter(([n]) => n.endsWith(`.${t.tld}`))
      .map(([name, v]) => ({ name, ...v })),
    sales: sales
      .filter((s) => s.tld === t.tld)
      .sort((a, b) => b.price_usd - a.price_usd)
      .slice(0, 5),
  };
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
};
