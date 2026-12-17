/**
 * Build-time access to the dataset in ../data/out (written by the pipeline's build step).
 * Pages import from here; interactive islands get slim JSON from the endpoints in
 * src/pages/data/ instead, so no page ships the full 1.6 MB file.
 */
import metaJson from "../../../data/out/meta.json";
import namesJson from "../../../data/out/names.json";
import operatorsJson from "../../../data/out/operators.json";
import salesJson from "../../../data/out/sales.json";
import tldsJson from "../../../data/out/tlds.json";

export type Kind = "generic" | "country" | "brand" | "sponsored" | "special" | "test";
export type Access = "open" | "partial" | "restricted" | "closed" | "none" | "unknown";

export interface Prices {
  registration?: number;
  renewal?: number;
  transfer?: number;
}

export interface Tld {
  tld: string;
  label: string;
  idn: boolean;
  script: string | null;
  transliteration: string | null;
  kind: Kind;
  status: "active" | "retired" | "reserved" | "eligible";
  country: { code: string | null; name: string; numeric: string | null } | null;
  manager: string | null;
  manager_country: string | null;
  parent: string | null;
  backend: string | null;
  website: string | null;
  whois: string | null;
  rdap: string | null;
  delegated: string | null;
  first_report: string | null;
  contract_signed: string | null;
  removed: string | null;
  brand: boolean;
  registrations: {
    count: number;
    as_of: string;
    source: "icann_reports" | "registries";
    source_kind?: "registry" | "aggregator";
    source_url?: string;
    note?: string | null;
    adds?: number;
    deletes?: number;
    registrars?: number;
    yoy?: number;
    count_year_before?: number;
  } | null;
  prices: { porkbun?: Prices; cloudflare?: Prices } | null;
  popularity: {
    top_1000: number;
    top_10000: number;
    top_100000: number;
    top_1000000: number;
    best: [number, string][];
  } | null;
  policy: {
    access: Access;
    note?: string;
    local_presence?: string;
    direct_second_level?: string;
    registry?: string;
    fact?: string;
    source_url?: string;
    more_sources?: string[];
  };
}

export interface Operator {
  name: string;
  slug: string;
  tlds: string[];
  entities: string[];
  countries: string[];
  kinds: Record<string, number>;
  registrations: number | null;
  top_sites: number;
}

export interface Source {
  name: string;
  url: string;
  as_of: string;
}

export interface NameResult {
  status: "available" | "reserved" | "for_sale" | "parked" | "in_use" | "registered" | "unknown";
  via: string;
  registered?: string;
  registrar?: string;
  marketplace?: string;
  parking?: string;
  /** free, but only for registrants meeting the TLD's local rules */
  condition?: string;
  checked: string;
}

export interface Sale {
  domain: string;
  tld: string;
  price_usd: number;
  year: number | null;
  note: string | null;
  buyer: string | null;
  source_url: string;
  list: "alltime" | "tld_top";
}

export const tlds = tldsJson.tlds as unknown as Tld[];
export const active = tlds.filter((t) => t.status === "active");
export const operators = operatorsJson.operators as unknown as Operator[];
export const meta = metaJson as unknown as {
  as_of: string;
  sources: Record<string, Source>;
  totals: {
    strings: number;
    active: number;
    retired: number;
    kinds: Record<string, number>;
    idn: number;
    operators: number;
    registrations: number;
    with_registrations: number;
    with_price: number;
    median_renewal: number;
  };
};
export const names = namesJson as unknown as {
  as_of?: string;
  words?: string[];
  tlds?: string[];
  names?: Record<string, NameResult>;
  renewal?: Record<string, number | null>;
};
export const sales = salesJson.sales as Sale[];

export const byTld = new Map(tlds.map((t) => [t.tld, t]));
export const operatorByName = new Map(operators.map((o) => [o.name, o]));

export const KIND_LABEL: Record<Kind, string> = {
  generic: "Generic",
  country: "Country code",
  brand: "Brand",
  sponsored: "Sponsored",
  special: "Special-use",
  test: "Test",
};

export const ACCESS_LABEL: Record<Access, string> = {
  open: "Open to all",
  partial: "Open with conditions",
  restricted: "Restricted",
  closed: "Closed (brand)",
  none: "Not registrable",
  unknown: "Not classified",
};

/** The display form of a TLD: ".com", ".рф (xn--p1ai)" → label with leading dot. */
export const dot = (t: Pick<Tld, "label">) => `.${t.label}`;

export const renewal = (t: Tld) => t.prices?.porkbun?.renewal ?? t.prices?.cloudflare?.renewal;
export const registration = (t: Tld) =>
  t.prices?.porkbun?.registration ?? t.prices?.cloudflare?.registration;

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");

export const fmtCount = (n: number | null | undefined) => (n == null ? "–" : compact.format(n));
export const fmtFull = (n: number | null | undefined) => (n == null ? "–" : full.format(n));
export const fmtUsd = (n: number | null | undefined, digits = 2) =>
  n == null
    ? "–"
    : `$${n.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const fmtPct = (n: number | null | undefined) =>
  n == null ? "–" : `${n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;

/** "2026-08-31" → "Aug 2026"; "2026-12" → "Dec 2026". */
export function fmtMonth(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [y, m] = iso.split("-").map(Number);
  if (!m) return String(y);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const year = (iso: string | null | undefined) => (iso ? iso.slice(0, 4) : null);

/** Source label and link for a TLD's registration figure. */
export function registrationSource(t: Tld): { label: string; url: string } | null {
  const r = t.registrations;
  if (!r) return null;
  if (r.source === "icann_reports") {
    return {
      label: `ICANN monthly registry report, ${fmtMonth(r.as_of)}`,
      url: `https://www.icann.org/resources/pages/registry-reports`,
    };
  }
  return {
    label: `${r.source_kind === "aggregator" ? "Estimate (aggregator)" : "Registry"}, ${fmtMonth(r.as_of)}`,
    url: r.source_url ?? "",
  };
}

export const operatorSlug = (name: string | null) =>
  name ? operatorByName.get(name)?.slug ?? null : null;
