/**
 * The home page chart: every active TLD as a circle, packed into one cluster per group.
 * Circle area follows the chosen measure (registrations, renewal price or top sites), colour
 * and grouping follow the chosen attribute (category, operator, back-end, access). Click a
 * circle for the detail panel; drag and scroll to pan and zoom.
 *
 * Layout: d3-hierarchy's packSiblings per group, then the group circles packed the same way
 * and fitted into the viewport. Zoom: d3-zoom on the SVG, applied to one <g> directly
 * (no React render per frame); labels are re-placed once per animation frame.
 */
import { packEnclose, packSiblings } from "d3-hierarchy";
import { select } from "d3-selection";
import "d3-transition";
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { Switch } from "@base-ui/react/switch";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { Toggle } from "@base-ui/react/toggle";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DetailPanel from "./DetailPanel.tsx";
import InfoDot from "./InfoDot.tsx";
import { KIND_COLOR, KIND_ORDER, fmtCount, fmtUsd, loadRows, type Row } from "../lib/rows";
import "./overview.css";

type SizeKey = "registrations" | "price" | "sites";
type ColorKey = "kind" | "operator" | "backend" | "access";

const SIZES: Record<SizeKey, { label: string; get: (r: Row) => number | null; fmt: (n: number) => string; unit: string }> = {
  registrations: { label: "Registrations", get: (r) => r.r, fmt: fmtCount, unit: "registered domains" },
  price: { label: "Price", get: (r) => r.pn, fmt: (n) => fmtUsd(n).replace(/\.00$/, ""), unit: "a year to renew" },
  sites: { label: "Top sites", get: (r) => (r.s > 0 ? r.s : null), fmt: fmtCount, unit: "sites in the top million" },
};

const COLOR_LABEL: Record<ColorKey, string> = {
  kind: "Category",
  operator: "Operator",
  backend: "Back-end",
  access: "Access",
};

/** Categorical slots for operator and back-end groups – dataviz palette (dark steps). The only
 *  four of its hues that stay ≥ 15 ΔE apart for normal vision on #06070b (validator, all pairs);
 *  CVD separation is low, so every cluster also carries a direct label. Gold-adjacent yellow is
 *  third, never first. */
const CAT = ["#338ced", "#0aac23", "#d28e05", "#e24d8b"];
const OTHER = "#3d4252";
const UNKNOWN = "#30364a";
/** ordinal ramp, open → closed (blue steps 200…600, all ≥ 2:1 on the surface) */
const ACCESS: [string, string, string][] = [
  ["open", "Open to all", "#9dc8f7"],
  ["partial", "Open with conditions", "#519ced"],
  ["restricted", "Restricted", "#2370cd"],
  ["closed", "Closed (brand)", "#1757ac"],
  ["unknown", "Not classified", UNKNOWN],
];
const KIND_LABEL: Record<string, string> = {
  generic: "Generic",
  country: "Country code",
  sponsored: "Sponsored",
  brand: "Brand",
  special: "Special-use",
};

interface Group {
  key: string;
  label: string;
  color: string;
  /** dark text reads better on this fill */
  darkText: boolean;
  count: number;
  note?: string;
}

interface Placed {
  x: number;
  y: number;
  r: number;
}

interface Layout {
  nodes: Map<string, Placed & { group: string; missing: boolean }>;
  groups: Map<string, Placed>;
  /** px per unit of √weight, for the size key */
  unit: number;
}

function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const group = (key: string, label: string, color: string, count = 0, note?: string): Group => ({
  key,
  label,
  color,
  darkText: luminance(color) > 0.2,
  count,
  note,
});

/** The groups for one colour attribute (fixed order) and each row's group key. */
function grouping(rows: Row[], key: ColorKey): { groups: Group[]; of: (r: Row) => string } {
  /** the names with the most TLDs, plus the one with the most registrations (Verisign: .com) */
  const top = (pick: (r: Row) => string | null) => {
    const counts = new Map<string, number>();
    const regs = new Map<string, number>();
    for (const r of rows) {
      const v = pick(r);
      if (!v) continue;
      counts.set(v, (counts.get(v) ?? 0) + 1);
      regs.set(v, (regs.get(v) ?? 0) + (r.r ?? 0));
    }
    const byCount = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    const biggest = [...regs.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const picked = byCount.slice(0, CAT.length - 1);
    if (biggest && !picked.includes(biggest)) picked.push(biggest);
    else picked.push(byCount[CAT.length - 1]);
    return picked.filter(Boolean);
  };
  /** "National Internet Exchange of India (NIXI)" → "NIXI" */
  const short = (n: string) => n.match(/\(([^)]+)\)$/)?.[1] ?? n;
  let groups: Group[];
  let of: (r: Row) => string;
  if (key === "kind") {
    groups = KIND_ORDER.map((k) => group(k, KIND_LABEL[k], KIND_COLOR[k]));
    of = (r) => (r.k === "test" ? "special" : r.k);
  } else if (key === "operator") {
    const names = top((r) => r.o);
    groups = [
      ...names.map((n, i) => group(n, short(n), CAT[i])),
      group("~other", "Other operators", OTHER, 0, "Companies running fewer TLDs – most ccTLD registries"),
    ];
    const set = new Set(names);
    of = (r) => (r.o && set.has(r.o) ? r.o : "~other");
  } else if (key === "backend") {
    const names = top((r) => r.b);
    groups = [
      ...names.map((n, i) => group(n, short(n), CAT[i])),
      group("~other", "Other back-ends", OTHER),
      group("~unknown", "Back-end not known", UNKNOWN, 0, "Usually a registry running its own systems"),
    ];
    const set = new Set(names);
    of = (r) => (!r.b ? "~unknown" : set.has(r.b) ? r.b : "~other");
  } else {
    groups = ACCESS.map(([k, l, c]) => group(k, l, c));
    of = (r) => (r.a === "none" ? "unknown" : r.a);
  }
  const byKey = new Map(groups.map((g) => [g.key, g]));
  for (const r of rows) byKey.get(of(r))!.count++;
  return { groups: groups.filter((g) => g.count > 0), of };
}

/** Pack every TLD into its group's cluster, the clusters into one, and fit it to w×h. */
function computeLayout(
  rows: Row[],
  sizeKey: SizeKey,
  groups: Group[],
  of: (r: Row) => string,
  trueArea: boolean,
  w: number,
  h: number,
): Layout {
  const get = SIZES[sizeKey].get;
  const tf = (v: number) => (trueArea ? v : Math.sqrt(v));
  const present = rows.map(get).filter((v): v is number => v != null && v > 0).map(tf).sort((a, b) => a - b);
  // TLDs without a figure (and zeros) get a small floor size so they stay visible and clickable
  const floor = present[Math.floor(present.length * 0.04)] ?? 1;

  type C = { x: number; y: number; r: number; t?: string };
  const clusters: (C & { key: string; members: C[] })[] = [];
  for (const g of groups) {
    const members: C[] = rows
      .filter((r) => of(r) === g.key)
      .map((r) => {
        const v = get(r);
        return { x: 0, y: 0, r: Math.sqrt(Math.max(v != null && v > 0 ? tf(v) : floor, floor)), t: r.t };
      })
      .sort((a, b) => b.r - a.r);
    packSiblings(members);
    const e = packEnclose(members)!;
    for (const m of members) {
      m.x -= e.x;
      m.y -= e.y;
    }
    clusters.push({ key: g.key, x: 0, y: 0, r: e.r, members });
  }
  const gap = Math.max(...clusters.map((c) => c.r)) * 0.07;
  const outer = clusters.map((c) => ({ ...c, r: c.r + gap }));
  packSiblings(outer);
  // a wide arrangement on a tall screen (phones): mirror along the diagonal to fill the height
  {
    const bw = Math.max(...outer.map((c) => c.x + c.r)) - Math.min(...outer.map((c) => c.x - c.r));
    const bh = Math.max(...outer.map((c) => c.y + c.r)) - Math.min(...outer.map((c) => c.y - c.r));
    if (h > w * 1.15 && bw > bh * 1.15) {
      for (const c of outer) {
        [c.x, c.y] = [c.y, c.x];
        for (const m of c.members) [m.x, m.y] = [m.y, m.x];
      }
    }
  }
  const minX = Math.min(...outer.map((c) => c.x - c.r));
  const maxX = Math.max(...outer.map((c) => c.x + c.r));
  const minY = Math.min(...outer.map((c) => c.y - c.r));
  const maxY = Math.max(...outer.map((c) => c.y + c.r));
  // keep clear of the floating controls: a left column on wide screens, a top strip on narrow
  const inset = w >= 1100 ? { l: 316, t: 28, r: 28, b: 28 } : w >= 700 ? { l: 20, t: 150, r: 20, b: 20 } : { l: 10, t: 118, r: 10, b: 60 };
  const aw = w - inset.l - inset.r;
  const ah = h - inset.t - inset.b;
  const s = Math.min(aw / (maxX - minX), ah / (maxY - minY));
  const ox = inset.l + (aw - (maxX - minX) * s) / 2 - minX * s;
  const oy = inset.t + (ah - (maxY - minY) * s) / 2 - minY * s;

  const presentSet = new Set(rows.filter((r) => (get(r) ?? 0) > 0).map((r) => r.t));
  const nodes: Layout["nodes"] = new Map();
  const placedGroups: Layout["groups"] = new Map();
  outer.forEach((c, i) => {
    const cx = c.x * s + ox;
    const cy = c.y * s + oy;
    placedGroups.set(c.key, { x: cx, y: cy, r: clusters[i].r * s });
    for (const m of c.members) {
      nodes.set(m.t!, { x: cx + m.x * s, y: cy + m.y * s, r: m.r * s, group: c.key, missing: !presentSet.has(m.t!) });
    }
  });
  return { nodes, groups: placedGroups, unit: s };
}

/** 1, 2, 5 × 10ⁿ at or below n */
function nice(n: number) {
  const p = 10 ** Math.floor(Math.log10(n));
  return [5, 2, 1].map((m) => m * p).find((v) => v <= n) ?? p;
}

function readParams(): { size: SizeKey; color: ColorKey; trueArea: boolean } {
  const q = new URLSearchParams(window.location.search);
  const size = q.get("size") as SizeKey;
  const color = q.get("colour") as ColorKey;
  return {
    size: size in SIZES ? size : "registrations",
    color: color in COLOR_LABEL ? color : "kind",
    trueArea: q.has("area") ? q.get("area") === "true" : size === "price",
  };
}

export default function Overview() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initial = useMemo(readParams, []);
  const [size, setSize] = useState<SizeKey>(initial.size);
  const [color, setColor] = useState<ColorKey>(initial.color);
  const [trueArea, setTrueArea] = useState(initial.trueArea);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<ZoomTransform>(zoomIdentity);
  const [selected, setSelected] = useState<string | null>(null);
  const [hoverGroup, setHoverGroup] = useState<string | null>(null);
  const [pinnedGroup, setPinnedGroup] = useState<string | null>(null);
  const [tip, setTip] = useState<{ t: string; x: number; y: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);

  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    loadRows().then(setRows, (e: Error) => setError(e.message));
    if (window.matchMedia("(max-width: 760px)").matches) setLegendOpen(false);
  }, []);

  // size of the chart area
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setDims({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // zoom behaviour
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !dims) return;
    const z = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.6, 60])
      .on("zoom", (e: { transform: ZoomTransform }) => {
        gRef.current?.setAttribute("transform", e.transform.toString());
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => setView(e.transform));
        setTip(null);
      });
    zoomRef.current = z;
    select(svg).call(z).on("dblclick.zoom", null);
    return () => {
      select(svg).on(".zoom", null);
    };
  }, [dims]);

  const { groups, of } = useMemo(
    () => (rows ? grouping(rows, color) : { groups: [] as Group[], of: () => "" }),
    [rows, color],
  );
  const groupByKey = useMemo(() => new Map(groups.map((g) => [g.key, g])), [groups]);
  const rowByTld = useMemo(() => new Map((rows ?? []).map((r) => [r.t, r])), [rows]);

  const layout = useMemo(
    () => (rows && dims && dims.w > 0 ? computeLayout(rows, size, groups, of, trueArea, dims.w, dims.h) : null),
    [rows, size, groups, of, trueArea, dims],
  );

  // hide labels while circles glide to their new places
  const first = useRef(true);
  useEffect(() => {
    if (!layout) return;
    if (first.current) {
      first.current = false;
      return;
    }
    setMoving(true);
    const id = window.setTimeout(() => setMoving(false), 720);
    return () => window.clearTimeout(id);
  }, [layout]);

  // keep the choice in the URL so a view can be shared
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.delete("size");
    q.delete("colour");
    q.delete("area");
    if (size !== "registrations") q.set("size", size);
    if (color !== "kind") q.set("colour", color);
    if (trueArea !== (size === "price")) q.set("area", String(trueArea));
    const s = q.toString();
    history.replaceState(null, "", `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`);
  }, [size, color, trueArea]);

  const panelWidth = () => (window.matchMedia("(max-width: 900px)").matches ? 0 : 440);

  /** Pan (and zoom in, if it's tiny) so a TLD sits in the free part of the screen. */
  const focus = useCallback(
    (t: string, always: boolean) => {
      const n = layout?.nodes.get(t);
      const svg = svgRef.current;
      const z = zoomRef.current;
      if (!n || !svg || !z || !dims) return;
      const cur = view;
      const pw = panelWidth();
      const mobile = pw === 0 && dims.w < 900;
      const sx = cur.applyX(n.x);
      const sy = cur.applyY(n.y);
      const hidden = sx > dims.w - pw - 24 || sx < 24 || sy < 24 || sy > (mobile ? dims.h * 0.42 : dims.h - 24);
      if (!always && !hidden) return;
      const k = Math.min(60, Math.max(cur.k, 22 / n.r));
      const cx = (dims.w - pw) / 2;
      const cy = mobile ? dims.h * 0.22 : dims.h / 2;
      const next = zoomIdentity.translate(cx - n.x * k, cy - n.y * k).scale(k);
      select(svg).transition().duration(650).call(z.transform, next);
    },
    [layout, view, dims],
  );

  // selection lives in the URL hash (#com), so the ⌘K search and shared links can set it
  useEffect(() => {
    const fromHash = () => {
      const t = decodeURIComponent(window.location.hash.slice(1));
      setSelected(t && rowByTld.has(t) ? t : null);
      return t;
    };
    const t = fromHash();
    if (t) requestAnimationFrame(() => focus(t, true));
    const onHash = () => {
      const t = fromHash();
      if (t) focus(t, true);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
    // focus changes on every zoom; only re-bind when the data or layout changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowByTld, layout]);

  const choose = (t: string | null) => {
    setSelected(t);
    const url = `${window.location.pathname}${window.location.search}${t ? `#${t}` : ""}`;
    history.replaceState(null, "", url);
    if (t) focus(t, false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selected) choose(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const resetView = () => {
    const svg = svgRef.current;
    const z = zoomRef.current;
    if (svg && z) select(svg).transition().duration(600).call(z.transform, zoomIdentity);
  };
  const zoomBy = (f: number) => {
    const svg = svgRef.current;
    const z = zoomRef.current;
    if (svg && z) select(svg).transition().duration(300).call(z.scaleBy, f);
  };

  const activeGroup = hoverGroup ?? pinnedGroup;

  // labels in screen space, so text keeps its size at any zoom
  const labels = useMemo(() => {
    if (!layout || !rows || !dims) return [];
    const out: { t: string; x: number; y: number; fs: number; text: string; sub: string | null; dark: boolean }[] = [];
    const fmt = SIZES[size].fmt;
    for (const r of rows) {
      const n = layout.nodes.get(r.t)!;
      const rs = n.r * view.k;
      if (rs < 11) continue;
      const x = view.applyX(n.x);
      const y = view.applyY(n.y);
      if (x < -rs || x > dims.w + rs || y < -rs || y > dims.h + rs) continue;
      const text = `.${r.l}`;
      const fs = Math.min(24, rs * 0.5, (2.9 * rs) / (text.length + 0.6));
      if (fs < 8.5) continue;
      const v = SIZES[size].get(r);
      const sub = rs >= 30 && v != null ? fmt(v) : null;
      const g = groupByKey.get(n.group)!;
      out.push({ t: r.t, x, y, fs, text, sub, dark: !n.missing && g.darkText });
    }
    return out;
  }, [layout, rows, dims, view, size, groupByKey]);

  // cluster names above each cluster, skipping any that would collide with one already placed
  const groupLabels = useMemo(() => {
    if (!layout || !dims) return [];
    const placed: { key: string; label: string; count: number; x: number; y: number; x0: number; x1: number }[] = [];
    const order = [...groups].sort((a, b) => b.count - a.count);
    for (const g of order) {
      const p = layout.groups.get(g.key)!;
      const half = ((g.label.length + String(g.count).length + 1) * 7.4) / 2;
      const x = Math.min(Math.max(view.applyX(p.x), half + 4), dims.w - half - 4);
      const y = view.applyY(p.y - p.r) - 8;
      if (p.r * view.k < 12 || y < 12 || y > dims.h) continue;
      const clash = placed.some((q) => Math.abs(q.y - y) < 16 && x - half < q.x1 && x + half > q.x0);
      if (!clash) placed.push({ key: g.key, label: g.label, count: g.count, x, y, x0: x - half, x1: x + half });
    }
    return placed;
  }, [layout, dims, groups, view]);

  const sizeLegend = useMemo(() => {
    if (!rows || !layout) return [];
    const vals = rows.map(SIZES[size].get).filter((v): v is number => v != null && v > 0);
    const max = Math.max(...vals);
    const step = trueArea ? 10 : 100;
    const refs = [nice(max), nice(max / step), nice(max / step / step)];
    return refs.map((v) => ({ v, r: layout.unit * Math.sqrt(trueArea ? v : Math.sqrt(v)) * view.k }));
  }, [rows, layout, size, trueArea, view.k]);

  const onPointer = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const t = (e.target as Element).getAttribute?.("data-t");
    const box = boxRef.current!.getBoundingClientRect();
    setTip(t ? { t, x: e.clientX - box.left, y: e.clientY - box.top } : null);
  };

  const onClick = (e: React.MouseEvent) => {
    if (e.defaultPrevented) return;
    const t = (e.target as Element).getAttribute?.("data-t");
    choose(t && t !== selected ? t : t ? t : null);
  };

  const selNode = selected ? layout?.nodes.get(selected) : undefined;
  const tipRow = tip ? rowByTld.get(tip.t) : undefined;
  const selRow = selected ? rowByTld.get(selected) : undefined;

  return (
    <div className={`ov${selected ? " has-panel" : ""}`}>
      <div className="ov-chart" ref={boxRef}>
        {error && <p className="ov-msg">{error}</p>}
        {!rows && !error && <p className="ov-msg">Loading 1,435 top-level domains…</p>}
        {dims && (
          <svg
            ref={svgRef}
            width={dims.w}
            height={dims.h}
            className={activeGroup ? "dimming" : undefined}
            onPointerMove={onPointer}
            onPointerLeave={() => setTip(null)}
            onClick={onClick}
            role="img"
            aria-label={`Circle chart of ${rows?.length ?? ""} top-level domains, sized by ${SIZES[size].label.toLowerCase()} and grouped by ${COLOR_LABEL[color].toLowerCase()}. The table view on the Explore page lists the same data.`}
          >
            <g ref={gRef}>
              {layout &&
                groups.map((g) => {
                  const p = layout.groups.get(g.key)!;
                  return (
                    <circle
                      key={g.key}
                      className="grp"
                      r={1}
                      style={{ transform: `translate(${p.x}px, ${p.y}px) scale(${p.r})` }}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                })}
              {layout &&
                rows!.map((r) => {
                  const n = layout.nodes.get(r.t)!;
                  const g = groupByKey.get(n.group)!;
                  const dim = activeGroup != null && activeGroup !== n.group;
                  return (
                    <circle
                      key={r.t}
                      data-t={r.t}
                      className={`b${n.missing ? " missing" : ""}${dim ? " dim" : ""}`}
                      r={1}
                      style={{
                        transform: `translate(${n.x}px, ${n.y}px) scale(${n.r})`,
                        ["--c" as string]: g.color,
                      }}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                })}
              {selNode && (
                <circle
                  className="sel"
                  r={1}
                  style={{ transform: `translate(${selNode.x}px, ${selNode.y}px) scale(${selNode.r + 2 / view.k})` }}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
            <g className={`labels${moving ? " hide" : ""}`} aria-hidden="true">
              {groupLabels.map((l) => (
                <text key={l.key} className="glabel" x={l.x} y={l.y}>
                  {l.label} <tspan className="gcount">{l.count}</tspan>
                </text>
              ))}
              {labels.map((l) => (
                <text
                  key={l.t}
                  className={`blabel${l.dark ? " dark" : ""}`}
                  x={l.x}
                  y={l.sub ? l.y - l.fs * 0.2 : l.y}
                  fontSize={l.fs}
                >
                  {l.text}
                  {l.sub && (
                    <tspan x={l.x} dy={l.fs * 0.95} fontSize={Math.max(9, l.fs * 0.6)} className="bsub">
                      {l.sub}
                    </tspan>
                  )}
                </text>
              ))}
            </g>
          </svg>
        )}

        {tipRow && tip && (
          <div
            className="ov-tip"
            style={{
              left: Math.min(tip.x + 16, (dims?.w ?? 0) - 250),
              top: Math.min(tip.y + 16, (dims?.h ?? 0) - 120),
            }}
            aria-hidden="true"
          >
            <p className="tip-name">.{tipRow.l}</p>
            <p className="tip-meta">
              {KIND_LABEL[tipRow.k === "test" ? "special" : tipRow.k]}
              {tipRow.c && ` · ${tipRow.c}`}
              {tipRow.o && ` · ${tipRow.o}`}
            </p>
            <dl className="tip-figs">
              <dt>Registrations</dt>
              <dd>{tipRow.r != null ? fmtCount(tipRow.r) : "–"}</dd>
              <dt>Renewal / yr</dt>
              <dd>{tipRow.pn != null ? fmtUsd(tipRow.pn) : "–"}</dd>
              <dt>Top sites</dt>
              <dd>{fmtCount(tipRow.s)}</dd>
            </dl>
            <p className="tip-hint">Click for details</p>
          </div>
        )}
      </div>

      <section className="ov-controls" aria-label="Chart settings">
        <div className="ctl">
          <span className="ctl-label" id="size-label">
            Size
            <InfoDot label="How circle size works">
              <p>
                <strong>Registrations</strong>: domains registered, from ICANN's monthly registry reports (gTLDs)
                or the registry's own figure (ccTLDs).
              </p>
              <p>
                <strong>Price</strong>: what renewing a name costs per year at Porkbun, or at cost at Cloudflare
                where Porkbun doesn't sell it.
              </p>
              <p>
                <strong>Top sites</strong>: how many of the Tranco top-million websites use the ending.
              </p>
              <p className="faint">
                {trueArea
                  ? "Circle area is proportional to the value."
                  : "Circle area is proportional to the square root of the value, so small endings stay visible next to .com. Switch on true area for the real proportions."}{" "}
                Hollow circles have no figure.
              </p>
            </InfoDot>
          </span>
          <ToggleGroup
            className="seg"
            aria-labelledby="size-label"
            value={[size]}
            onValueChange={(v) => {
              if (!v[0]) return;
              setSize(v[0] as SizeKey);
              // prices span 1:600, true area reads well; counts span 1:10⁸, √ keeps small ones visible
              setTrueArea(v[0] === "price");
            }}
          >
            {(Object.keys(SIZES) as SizeKey[]).map((k) => (
              <Toggle key={k} value={k} className="seg-item">
                {SIZES[k].label}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
        <div className="ctl">
          <span className="ctl-label" id="colour-label">
            Colour
            <InfoDot label="What the colours mean">
              <p>
                <strong>Category</strong>: IANA's type – generic, country code, sponsored – plus brand TLDs
                (Spec 13) and special-use names.
              </p>
              <p>
                <strong>Operator</strong>: the company behind the registry, with its shell entities merged
                (Identity Digital alone signs as Binky Moon, Dog Beach and dozens more).
              </p>
              <p>
                <strong>Back-end</strong>: who runs the registry's technical systems – often not the operator.
              </p>
              <p>
                <strong>Access</strong>: who may register a name.
              </p>
              <p className="faint">
                Colour marks the three operators and back-ends with the most TLDs, plus the one with the most
                registrations; the rest are grey. Each cluster is labelled.
              </p>
            </InfoDot>
          </span>
          <ToggleGroup
            className="seg"
            aria-labelledby="colour-label"
            value={[color]}
            onValueChange={(v) => {
              if (!v[0]) return;
              setColor(v[0] as ColorKey);
              setPinnedGroup(null);
            }}
          >
            {(Object.keys(COLOR_LABEL) as ColorKey[]).map((k) => (
              <Toggle key={k} value={k} className="seg-item">
                {COLOR_LABEL[k]}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
        <label className="ctl ctl-switch">
          <Switch.Root className="switch" checked={trueArea} onCheckedChange={setTrueArea}>
            <Switch.Thumb className="switch-thumb" />
          </Switch.Root>
          True area
        </label>

        <div className="legend">
          <button
            type="button"
            className="legend-toggle"
            aria-expanded={legendOpen}
            onClick={() => setLegendOpen((o) => !o)}
          >
            Legend
            <span aria-hidden="true">{legendOpen ? "−" : "+"}</span>
          </button>
          {legendOpen && (
            <>
              <ul className="legend-list">
                {groups.map((g) => (
                  <li key={g.key}>
                    <button
                      type="button"
                      aria-pressed={pinnedGroup === g.key}
                      onPointerEnter={() => setHoverGroup(g.key)}
                      onPointerLeave={() => setHoverGroup(null)}
                      onFocus={() => setHoverGroup(g.key)}
                      onBlur={() => setHoverGroup(null)}
                      onClick={() => setPinnedGroup((p) => (p === g.key ? null : g.key))}
                      title={g.note ? `${g.label} – ${g.note}` : g.label}
                    >
                      <span className="sw" style={{ background: g.color }} />
                      <span className="lg-name">{g.label}</span>
                      <span className="lg-count">{g.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {sizeLegend.length > 0 && (() => {
                // nested circles, bottom-aligned, each value on a leader line from its top
                const R = Math.max(14, Math.min(36, sizeLegend[0].r));
                const H = R * 2 + 4;
                const fmt = SIZES[size].fmt;
                let lastY = -Infinity;
                return (
                  <div className="size-key">
                    <svg width="230" height={H} role="img" aria-label={`Circle size: ${sizeLegend.map((s) => fmt(s.v)).join(", ")} ${SIZES[size].unit}`}>
                      {sizeLegend.map((s, i) => {
                        const r = Math.max((s.r / sizeLegend[0].r) * R, 1);
                        const top = H - 2 - 2 * r;
                        const ly = Math.max(top, lastY + 12);
                        lastY = ly;
                        return (
                          <g key={i}>
                            <circle cx={R + 2} cy={H - 2 - r} r={r} className="sk-c" />
                            <path d={`M${R + 2} ${top}H${2 * R + 14}L${2 * R + 18} ${ly}`} className="sk-l" />
                            <text x={2 * R + 22} y={ly} className="sk-t">
                              {fmt(s.v)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                    <p className="faint">Circle area: {SIZES[size].unit}</p>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </section>

      <div className="ov-zoom" role="group" aria-label="Zoom">
        <button type="button" onClick={() => zoomBy(1.6)} aria-label="Zoom in">
          +
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.6)} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={resetView} aria-label="Reset view" className="reset">
          Reset
        </button>
      </div>

      {selRow && <DetailPanel row={selRow} onClose={() => choose(null)} />}
    </div>
  );
}
