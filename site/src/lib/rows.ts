/**
 * The slim row format of /data/tlds.json, shared by the islands (overview, explorer, search).
 * Short keys keep the file small; this type is the one place that names them.
 */
import type { Access, Kind } from "./data";

export interface Row {
  /** A-label, e.g. "xn--p1ai" */
  t: string;
  /** display label, e.g. "рф" */
  l: string;
  k: Kind;
  /** parent company */
  o: string | null;
  /** parent company slug (operator page) */
  os: string | null;
  /** country name (ccTLDs) */
  c: string | null;
  /** registered domains */
  r: number | null;
  /** registrations are an aggregator estimate */
  re: boolean;
  /** year-over-year growth (gTLDs) */
  g: number | null;
  /** first-year price, USD */
  pr: number | null;
  /** renewal price, USD */
  pn: number | null;
  /** at-cost renewal (Cloudflare), USD */
  pc: number | null;
  /** entries in the Tranco top 1M */
  s: number;
  a: Access;
  /** year delegated */
  d: number | null;
  i: boolean;
  /** registry back-end */
  b: string | null;
}

export const KIND_ORDER: Kind[] = ["generic", "country", "sponsored", "brand", "special"];

/** Same values as the --k-* tokens in global.css (canvas and SVG can't read CSS variables). */
export const KIND_COLOR: Record<string, string> = {
  generic: "#6a98f0",
  country: "#2fae9b",
  sponsored: "#9c84e6",
  brand: "#e05a7f",
  special: "#a8a23a",
  test: "#a8a23a",
};

export async function loadRows(): Promise<Row[]> {
  const res = await fetch("/data/tlds.json");
  if (!res.ok) throw new Error(`Couldn't load the TLD list (HTTP ${res.status}).`);
  return res.json();
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const fmtCount = (n: number | null) => (n == null ? "–" : compact.format(n));
export const fmtUsd = (n: number | null) =>
  n == null ? "–" : `$${n.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtPct = (n: number | null) =>
  n == null ? "–" : `${n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;
