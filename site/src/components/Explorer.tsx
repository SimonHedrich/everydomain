/**
 * Explorer: every active TLD in one sortable, filterable table (react-virtuoso renders only
 * the visible rows). Filters and sort live in the URL query, so a view can be shared:
 * /explore/?kind=country&access=open&sort=pn&dir=asc
 */
import { useEffect, useMemo, useState } from "react";
import { TableVirtuoso } from "react-virtuoso";
import { fmtCount, fmtPct, fmtUsd, KIND_ORDER, loadRows, type Row } from "../lib/rows";
import "./explorer.css";

type SortKey = "t" | "r" | "g" | "pr" | "pn" | "pc" | "s" | "d";
const COLUMNS: { key: SortKey; label: string; title: string; num: boolean }[] = [
  { key: "t", label: "TLD", title: "Top-level domain", num: false },
  { key: "r", label: "Domains", title: "Registered domains (ICANN reports for gTLDs, registry figures for ccTLDs)", num: true },
  { key: "g", label: "1-yr growth", title: "Change in registrations over twelve months (gTLDs)", num: true },
  { key: "pr", label: "1st year", title: "First-year price at Porkbun, USD", num: true },
  { key: "pn", label: "Renewal", title: "Renewal price per year at Porkbun, USD", num: true },
  { key: "pc", label: "At cost", title: "Cloudflare Registrar renewal – sold at wholesale cost", num: true },
  { key: "s", label: "Top sites", title: "Domains in the Tranco top 1M", num: true },
  { key: "d", label: "Since", title: "Year delegated to the root zone", num: true },
];
const KIND_NAME: Record<string, string> = {
  generic: "Generic",
  country: "Country code",
  brand: "Brand",
  sponsored: "Sponsored",
  special: "Special-use",
};
const ACCESS_NAME: Record<string, string> = {
  open: "Open to all",
  partial: "With conditions",
  restricted: "Restricted",
  closed: "Closed (brand)",
  none: "Not registrable",
  unknown: "Not classified",
};

interface State {
  q: string;
  kind: string;
  access: string;
  max: string;
  priced: boolean;
  sort: SortKey;
  dir: "asc" | "desc";
}

const DEFAULTS: State = { q: "", kind: "", access: "", max: "", priced: false, sort: "r", dir: "desc" };

function readUrl(): State {
  const p = new URLSearchParams(window.location.search);
  return {
    q: p.get("q") ?? "",
    kind: p.get("kind") ?? "",
    access: p.get("access") ?? "",
    max: p.get("max") ?? "",
    priced: p.get("priced") === "1",
    sort: (p.get("sort") as SortKey) ?? DEFAULTS.sort,
    dir: p.get("dir") === "asc" ? "asc" : "desc",
  };
}

function writeUrl(s: State) {
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.kind) p.set("kind", s.kind);
  if (s.access) p.set("access", s.access);
  if (s.max) p.set("max", s.max);
  if (s.priced) p.set("priced", "1");
  if (s.sort !== DEFAULTS.sort) p.set("sort", s.sort);
  if (s.dir !== DEFAULTS.dir) p.set("dir", s.dir);
  const qs = p.toString();
  history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
}

export default function Explorer() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<State>(DEFAULTS);

  useEffect(() => {
    setState(readUrl());
    loadRows().then(setRows, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => writeUrl(state), [state]);

  const set = (patch: Partial<State>) => setState((s) => ({ ...s, ...patch }));

  const view = useMemo(() => {
    if (!rows) return [];
    const q = state.q.trim().toLowerCase().replace(/^\./, "");
    const max = state.max ? Number(state.max) : null;
    const out = rows.filter(
      (r) =>
        (!q || r.t.includes(q) || r.l.toLowerCase().includes(q) || r.c?.toLowerCase().includes(q) || r.o?.toLowerCase().includes(q)) &&
        (!state.kind || r.k === state.kind) &&
        (!state.access || r.a === state.access) &&
        (!state.priced || r.pn != null) &&
        (max == null || (r.pn != null && r.pn <= max)),
    );
    const k = state.sort;
    const sign = state.dir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      if (k === "t") return sign * a.l.localeCompare(b.l);
      const av = a[k] as number | null;
      const bv = b[k] as number | null;
      if (av == null && bv == null) return a.t.localeCompare(b.t);
      if (av == null) return 1; // missing values always last
      if (bv == null) return -1;
      return sign * (av - bv) || a.t.localeCompare(b.t);
    });
    return out;
  }, [rows, state]);

  const sortBy = (key: SortKey) =>
    set({
      sort: key,
      dir: state.sort === key ? (state.dir === "asc" ? "desc" : "asc") : key === "t" ? "asc" : "desc",
    });

  // growth exists only once a year-earlier ICANN month is in the dataset
  const hasGrowth = !!rows?.some((r) => r.g != null);
  const columns = COLUMNS.filter((c) => c.key !== "g" || hasGrowth);
  const filtered = state.q || state.kind || state.access || state.max || state.priced;

  return (
    <div className="explorer">
      <form className="ex-filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="ex-search">
          <span className="visually-hidden">Search</span>
          <input
            type="search"
            value={state.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Filter by TLD, country or operator"
          />
        </label>
        <label>
          <span>Kind</span>
          <select value={state.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">All kinds</option>
            {KIND_ORDER.map((k) => (
              <option key={k} value={k}>
                {KIND_NAME[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Who may register</span>
          <select value={state.access} onChange={(e) => set({ access: e.target.value })}>
            <option value="">Any</option>
            {Object.entries(ACCESS_NAME).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Renewal up to</span>
          <select value={state.max} onChange={(e) => set({ max: e.target.value })}>
            <option value="">Any price</option>
            {[5, 10, 15, 20, 30, 50, 100].map((v) => (
              <option key={v} value={v}>
                ${v}/yr
              </option>
            ))}
          </select>
        </label>
        <label className="ex-check">
          <input type="checkbox" checked={state.priced} onChange={(e) => set({ priced: e.target.checked })} />
          <span>Only with a price</span>
        </label>
        <p className="ex-count" aria-live="polite">
          {rows ? `${view.length.toLocaleString("en")} of ${rows.length.toLocaleString("en")}` : ""}
          {filtered && (
            <button type="button" onClick={() => setState({ ...DEFAULTS, sort: state.sort, dir: state.dir })}>
              Clear filters
            </button>
          )}
        </p>
      </form>

      {error && <p className="ex-empty">{error}</p>}
      {!rows && !error && <p className="ex-empty">Loading every TLD…</p>}
      {rows && view.length === 0 && (
        <p className="ex-empty">
          Nothing matches. <button type="button" onClick={() => setState(DEFAULTS)}>Clear filters</button>
        </p>
      )}
      {rows && view.length > 0 && (
        <TableVirtuoso
          className="ex-table"
          useWindowScroll
          data={view}
          increaseViewportBy={400}
          fixedHeaderContent={() => (
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={c.num ? "r" : undefined}
                  aria-sort={state.sort === c.key ? (state.dir === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button type="button" title={c.title} onClick={() => sortBy(c.key)}>
                    {c.label}
                    <span className="ex-arrow" aria-hidden="true">
                      {state.sort === c.key ? (state.dir === "asc" ? "↑" : "↓") : ""}
                    </span>
                  </button>
                </th>
              ))}
              <th>Operator</th>
              <th>Access</th>
            </tr>
          )}
          itemContent={(_, r) => (
            <>
              <td>
                <a className="tld-name" href={`/tld/${r.t}/`}>
                  .{r.l}
                </a>
                <span className="kind ex-kind" data-kind={r.k}>
                  {r.c ?? KIND_NAME[r.k]}
                </span>
              </td>
              <td className="r">
                {fmtCount(r.r)}
                {r.re && <abbr title="Aggregator estimate, not a registry figure">*</abbr>}
              </td>
              {hasGrowth && (
                <td className={`r ${r.g == null ? "" : r.g >= 0 ? "up" : "down"}`}>{fmtPct(r.g)}</td>
              )}
              <td className="r">{fmtUsd(r.pr)}</td>
              <td className="r">{fmtUsd(r.pn)}</td>
              <td className="r faint">{fmtUsd(r.pc)}</td>
              <td className="r">{r.s ? r.s.toLocaleString("en") : "–"}</td>
              <td className="r faint">{r.d ?? "–"}</td>
              <td className="ex-op">
                {r.os ? <a href={`/operators/${r.os}/`}>{r.o}</a> : r.o ?? "–"}
              </td>
              <td className="ex-access">{ACCESS_NAME[r.a]}</td>
            </>
          )}
        />
      )}
    </div>
  );
}
