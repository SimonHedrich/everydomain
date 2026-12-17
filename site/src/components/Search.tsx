/**
 * ⌘K search over every active TLD, its country and its operator (cmdk).
 * The TLD list loads on first open, so pages don't pay for it up front.
 */
import { Command } from "cmdk";
import { useEffect, useMemo, useState } from "react";
import { fmtCount, fmtUsd, KIND_COLOR, loadRows, type Row } from "../lib/rows";
import "./search.css";

export default function Search() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !isTyping(e))) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open && !rows) loadRows().then(setRows, (e: Error) => setError(e.message));
  }, [open, rows]);

  const results = useMemo(() => {
    if (!rows) return { tlds: [], operators: [] };
    const q = query.trim().toLowerCase().replace(/^\./, "");
    const tlds = q
      ? rows
          .filter(
            (r) =>
              r.t.startsWith(q) ||
              r.l.toLowerCase().startsWith(q) ||
              r.c?.toLowerCase().includes(q) ||
              (q.length > 2 && r.o?.toLowerCase().includes(q)),
          )
          .sort((a, b) => score(b, q) - score(a, q))
          .slice(0, 40)
      : [...rows].sort((a, b) => (b.r ?? 0) - (a.r ?? 0)).slice(0, 12);
    const seen = new Map<string, { name: string; slug: string; count: number }>();
    if (q.length > 1) {
      for (const r of rows) {
        if (r.o && r.os && r.o.toLowerCase().includes(q)) {
          const e = seen.get(r.o) ?? { name: r.o, slug: r.os, count: 0 };
          e.count++;
          seen.set(r.o, e);
        }
      }
    }
    return { tlds, operators: [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 6) };
  }, [rows, query]);

  const go = (href: string) => {
    window.location.href = href;
  };
  /** On the overview, a TLD opens in the chart's detail panel; elsewhere, on its page. */
  const pick = (t: string) => {
    if (window.location.pathname === "/") {
      setOpen(false);
      window.location.hash = t;
    } else go(`/tld/${t}/`);
  };

  return (
    <>
      <button type="button" className="search-trigger" onClick={() => setOpen(true)}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>Find a TLD</span>
        <kbd>⌘K</kbd>
      </button>
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Find a top-level domain"
        shouldFilter={false}
        className="search-dialog"
        overlayClassName="search-overlay"
      >
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder="A TLD, country or operator – .ai, Germany, Google…"
        />
        <Command.List>
          {error && <div className="search-empty">{error}</div>}
          {!rows && !error && <Command.Loading>Loading 1,435 TLDs…</Command.Loading>}
          {rows && (
            <Command.Empty>No TLD matches “{query}”. Try a country or an operator.</Command.Empty>
          )}
          {results.operators.length > 0 && (
            <Command.Group heading="Operators">
              {results.operators.map((o) => (
                <Command.Item
                  key={o.slug}
                  value={`op-${o.slug}`}
                  onSelect={() => go(`/operators/${o.slug}/`)}
                >
                  <span className="search-op">{o.name}</span>
                  <span className="search-meta">{o.count} TLDs</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
          {results.tlds.length > 0 && (
            <Command.Group heading={query ? "Top-level domains" : "Largest TLDs"}>
              {results.tlds.map((r) => (
                <Command.Item key={r.t} value={r.t} onSelect={() => pick(r.t)}>
                  <span className="search-dot" style={{ background: KIND_COLOR[r.k] }} />
                  <span className="search-tld">.{r.l}</span>
                  <span className="search-sub">{r.c ?? r.o}</span>
                  <span className="search-meta">
                    {r.r != null ? `${fmtCount(r.r)} domains` : ""}
                    {r.pn != null ? ` · ${fmtUsd(r.pn)}/yr` : ""}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  );
}

/** Exact matches first, then prefix matches, then size. */
function score(r: Row, q: string): number {
  let s = Math.log10((r.r ?? 0) + 10);
  if (r.t === q || r.l.toLowerCase() === q) s += 100;
  else if (r.t.startsWith(q) || r.l.toLowerCase().startsWith(q)) s += 50;
  return s;
}

function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}
