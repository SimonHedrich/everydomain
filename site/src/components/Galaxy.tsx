/**
 * The galaxy: every active TLD as a star in a 3D force-directed network (3d-force-graph,
 * Three.js). TLDs link to their parent company when it runs three or more; the rest gather
 * around a hub for their kind (country codes, brands, independent generics), so the big
 * operators and the country-code region form visible clusters.
 *
 * Star size follows the chosen measure on a log scale (otherwise .com dwarfs everything);
 * colour is the TLD kind. Click a star for its card, a hub to light up its TLDs.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ForceGraph3DInstance } from "3d-force-graph";
import { fmtCount, fmtPct, fmtUsd, KIND_COLOR, KIND_ORDER, loadRows, type Row } from "../lib/rows";
import "./galaxy.css";

type Measure = "r" | "s" | "pn";
const MEASURES: { key: Measure; label: string; hint: string }[] = [
  { key: "r", label: "Registrations", hint: "registered domains" },
  { key: "s", label: "Top sites", hint: "sites in the Tranco top 1M" },
  { key: "pn", label: "Renewal price", hint: "USD per year" },
];
const KIND_NAME: Record<string, string> = {
  generic: "Generic",
  country: "Country code",
  brand: "Brand",
  sponsored: "Sponsored",
  special: "Special-use",
};
const HUB_MIN = 3;
const HUB_NAME: Record<string, string> = {
  generic: "Independent generics",
  country: "Country codes",
  brand: "Brands",
  sponsored: "Sponsored",
  special: "Special-use",
};

interface Node {
  id: string;
  hub: boolean;
  row?: Row;
  name: string;
  kind: string;
  count?: number;
  x?: number;
  y?: number;
  z?: number;
}

export default function Galaxy() {
  const mount = useRef<HTMLDivElement>(null);
  const graph = useRef<ForceGraph3DInstance | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [measure, setMeasure] = useState<Measure>("r");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Node | null>(null);
  const [webgl, setWebgl] = useState(true);
  const [ready, setReady] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(true);

  useEffect(() => {
    setControlsOpen(!matchMedia("(max-width: 760px)").matches);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const resetView = () => {
    setSelected(null);
    graph.current?.zoomToFit(800, 40, (n: object) => !(n as Node).hub);
  };

  useEffect(() => {
    loadRows().then(setRows, (e: Error) => setError(e.message));
  }, []);

  const data = useMemo(() => (rows ? buildGraph(rows) : null), [rows]);

  // create the scene once the data is there
  useEffect(() => {
    if (!data || !mount.current) return;
    if (!hasWebgl()) {
      setWebgl(false);
      return;
    }
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const [
        { default: ForceGraph3D },
        THREE,
        { default: SpriteText },
      ] = await Promise.all([
        import("3d-force-graph"),
        import("three"),
        import("three-spritetext"),
      ]);
      if (disposed || !mount.current) return;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const el = mount.current;
      let fitted = false;
      const textures = new Map<string, InstanceType<typeof THREE.CanvasTexture>>();
      const starTexture = (color: string) => {
        let t = textures.get(color);
        if (!t) {
          const c = document.createElement("canvas");
          c.width = c.height = 64;
          const g = c.getContext("2d")!;
          const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
          grad.addColorStop(0, "#fffaf0");
          grad.addColorStop(0.08, color);
          grad.addColorStop(0.3, `${color}66`);
          grad.addColorStop(1, `${color}00`);
          g.fillStyle = grad;
          g.fillRect(0, 0, 64, 64);
          t = new THREE.CanvasTexture(c);
          textures.set(color, t);
        }
        return t;
      };
      const maxLog = maxLogs(data);
      const labelled = new Set(
        data.nodes
          .filter((n) => !n.hub && n.row?.r)
          .sort((a, b) => (b.row!.r ?? 0) - (a.row!.r ?? 0))
          .slice(0, 28)
          .map((n) => n.id),
      );

      const fg = new ForceGraph3D(el, { controlType: "orbit" })
        .backgroundColor("#06070b")
        .showNavInfo(false)
        .width(el.clientWidth)
        .height(el.clientHeight)
        .nodeId("id")
        .nodeLabel((n: object) => tooltip(n as Node))
        .nodeThreeObject((n: object) => {
          const node = n as Node;
          const group = new THREE.Group();
          if (node.hub) {
            const big = node.kind !== "operator" || (node.count ?? 0) >= 20;
            if (big) {
              const size = node.kind === "operator" ? 6 + Math.min(5, (node.count ?? 0) / 30) : 9;
              const text = new SpriteText(node.name, size, "rgba(236,232,223,0.8)");
              text.fontFace = "Instrument Serif, serif";
              text.fontWeight = "400";
              text.position.y = node.kind === "operator" ? 6 : 10;
              group.add(text);
            }
            return group;
          }
          const color = KIND_COLOR[node.kind] ?? "#888888";
          const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: starTexture(color),
              transparent: true,
              depthWrite: false,
              blending: THREE.NormalBlending,
            }),
          );
          const initial = starScale(node.row!, "r", maxLog.r);
          sprite.scale.set(initial, initial, 1);
          group.add(sprite);
          if (labelled.has(node.id)) {
            const text = new SpriteText(`.${node.row!.l}`, 5, "rgba(236,232,223,0.92)");
            text.fontFace = "JetBrains Mono Variable, monospace";
            text.position.y = -9;
            group.add(text);
          }
          return group;
        })
        .linkColor(() => "rgba(140,150,180,0.5)")
        .linkOpacity(0.07)
        .linkWidth(0)
        .enableNodeDrag(false)
        .warmupTicks(reduced ? 400 : 160)
        .cooldownTicks(reduced ? 0 : 240)
        .onEngineStop(() => {
          if (!fitted) {
            fitted = true;
            fg.zoomToFit(reduced ? 0 : 1600, 40, (n: object) => !(n as Node).hub);
          }
        })
        .onNodeClick((n: object) => {
          const node = n as Node;
          setSelected(node);
          focus(fg, node);
        })
        .onBackgroundClick(() => setSelected(null))
        .graphData(data);

      // short-range repulsion keeps clusters compact; hubs push each other a bit further
      fg.d3Force("charge")?.strength((n: Node) => (n.hub ? -90 : -14)).distanceMax(220);
      fg.d3Force("link")?.distance((l: { target: Node }) => (l.target.kind === "operator" ? 16 : 24));


      // look a little left of the centre, so the network sits beside the headline
      const wide = el.clientWidth > 900;
      fg.cameraPosition({ x: wide ? -160 : 0, y: 0, z: 760 }, { x: wide ? -160 : 0, y: 0, z: 0 });
      const controls = fg.controls() as { autoRotate: boolean; autoRotateSpeed: number };
      controls.autoRotate = !reduced;
      controls.autoRotateSpeed = 0.35;
      const stopRotate = () => (controls.autoRotate = false);
      el.addEventListener("pointerdown", stopRotate, { once: true });
      el.addEventListener("wheel", stopRotate, { once: true, passive: true });

      const resize = new ResizeObserver(() => fg.width(el.clientWidth).height(el.clientHeight));
      resize.observe(el);
      graph.current = fg;
      setReady(true);
      cleanup = () => {
        resize.disconnect();
        fg._destructor();
      };
    })().catch((e: Error) => setError(`The 3D view failed to start: ${e.message}`));
    return () => {
      disposed = true;
      cleanup();
    };
  }, [data]);

  // size by the chosen measure, hide filtered kinds, dim what isn't selected
  useEffect(() => {
    const fg = graph.current;
    if (!fg || !data) return;
    const max = maxLogs(data)[measure];
    const focusSet = selectedSet(selected, data);
    for (const n of data.nodes as (Node & { __threeObj?: import("three").Object3D })[]) {
      const obj = n.__threeObj;
      if (!obj) continue;
      const visible = n.hub ? !hidden.has(n.kind) || n.kind === "operator" : !hidden.has(n.kind);
      obj.visible = visible;
      const lit = !focusSet || focusSet.has(n.id);
      obj.traverse((child) => {
        const mat = (child as { material?: { opacity: number } }).material;
        if (mat) mat.opacity = lit ? 1 : 0.12;
      });
      if (!n.hub) {
        const scale = starScale(n.row!, measure, max);
        obj.children[0]?.scale.set(scale, scale, 1);
      }
    }
  }, [measure, hidden, selected, data, ready]);

  const toggleKind = (k: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  return (
    <div className="galaxy">
      <div ref={mount} className="galaxy-canvas" aria-hidden="true" />
      {!rows && !error && <p className="galaxy-status">Charting 1,435 top-level domains…</p>}
      {error && <p className="galaxy-status">{error}</p>}
      {!webgl && (
        <p className="galaxy-status">
          Your browser can't show the 3D view. Every TLD is in the <a href="/explore/">explorer</a>.
        </p>
      )}

      <button
        type="button"
        className="galaxy-toggle"
        aria-expanded={controlsOpen}
        aria-controls="galaxy-controls"
        onClick={() => setControlsOpen((o) => !o)}
      >
        Size &amp; kinds
      </button>
      <div
        id="galaxy-controls"
        className="galaxy-controls"
        role="group"
        aria-label="Galaxy controls"
        hidden={!controlsOpen}
      >
        <fieldset>
          <legend>Star size</legend>
          {MEASURES.map((m) => (
            <label key={m.key} title={m.hint}>
              <input
                type="radio"
                name="measure"
                checked={measure === m.key}
                onChange={() => setMeasure(m.key)}
              />
              <span>{m.label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Kinds</legend>
          {KIND_ORDER.map((k) => (
            <label key={k}>
              <input type="checkbox" checked={!hidden.has(k)} onChange={() => toggleKind(k)} />
              <span className="kind" data-kind={k}>
                {KIND_NAME[k]}
              </span>
            </label>
          ))}
        </fieldset>
        <button type="button" className="galaxy-reset" onClick={resetView}>
          Reset view
        </button>
      </div>

      {selected && <Card node={selected} data={data!} onClose={() => setSelected(null)} />}
    </div>
  );
}

function Card({ node, data, onClose }: { node: Node; data: Graph; onClose: () => void }) {
  if (node.hub) {
    const members = data.nodes
      .filter((n) => !n.hub && data.parentOf.get(n.id) === node.id)
      .sort((a, b) => (b.row!.r ?? 0) - (a.row!.r ?? 0));
    const total = members.reduce((s, n) => s + (n.row!.r ?? 0), 0);
    const slug = members[0]?.row?.os;
    return (
      <aside className="galaxy-card" aria-live="polite">
        <button type="button" className="card-close" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
        <h2>{node.name}</h2>
        <p className="muted">
          {members.length} TLDs{total ? ` · ${fmtCount(total)} domains` : ""}
        </p>
        <ul className="card-tlds">
          {members.slice(0, 24).map((m) => (
            <li key={m.id}>
              <a href={`/tld/${m.row!.t}/`}>.{m.row!.l}</a>
            </li>
          ))}
          {members.length > 24 && <li className="faint">+{members.length - 24} more</li>}
        </ul>
        {node.kind === "operator" && slug && (
          <a className="card-link" href={`/operators/${slug}/`}>
            All of {node.name} →
          </a>
        )}
      </aside>
    );
  }
  const r = node.row!;
  return (
    <aside className="galaxy-card" aria-live="polite">
      <button type="button" className="card-close" onClick={onClose} aria-label="Close">
        <CloseIcon />
      </button>
      <h2 className="card-tld">.{r.l}</h2>
      <p className="kind" data-kind={r.k}>
        {KIND_NAME[r.k]}
        {r.c ? ` · ${r.c}` : ""}
      </p>
      <dl className="card-facts">
        <div>
          <dt>Registered</dt>
          <dd>
            {fmtCount(r.r)}
            {r.re ? <span className="faint"> est.</span> : null}
            {r.g != null && (
              <span className={r.g >= 0 ? "up" : "down"}> {fmtPct(r.g)} yr</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Renewal</dt>
          <dd>{r.pn != null ? `${fmtUsd(r.pn)}/yr` : "–"}</dd>
        </div>
        <div>
          <dt>Top sites</dt>
          <dd>{r.s ? `${r.s.toLocaleString("en")} in top 1M` : "none in top 1M"}</dd>
        </div>
        <div>
          <dt>Operator</dt>
          <dd>{r.o ?? "–"}</dd>
        </div>
      </dl>
      <a className="card-link" href={`/tld/${r.t}/`}>
        Everything about .{r.l} →
      </a>
    </aside>
  );
}

interface Graph {
  nodes: Node[];
  links: { source: string; target: string }[];
  parentOf: Map<string, string>;
}

function buildGraph(rows: Row[]): Graph {
  const byOperator = new Map<string, Row[]>();
  for (const r of rows) {
    if (r.o) byOperator.set(r.o, [...(byOperator.get(r.o) ?? []), r]);
  }
  const nodes: Node[] = [];
  const links: { source: string; target: string }[] = [];
  const parentOf = new Map<string, string>();
  const hubs = new Set<string>();
  const hub = (id: string, name: string, kind: string, count: number) => {
    if (!hubs.has(id)) {
      hubs.add(id);
      nodes.push({ id, hub: true, name, kind, count });
    }
  };
  for (const r of rows) {
    const id = `tld:${r.t}`;
    nodes.push({ id, hub: false, row: r, name: `.${r.l}`, kind: r.k });
    const siblings = r.o ? byOperator.get(r.o)! : [];
    let target: string;
    if (r.o && siblings.length >= HUB_MIN) {
      target = `op:${r.o}`;
      hub(target, r.o, "operator", siblings.length);
    } else {
      target = `kind:${r.k}`;
      hub(target, HUB_NAME[r.k] ?? r.k, r.k, 0);
    }
    links.push({ source: id, target });
    parentOf.set(id, target);
  }
  return { nodes, links, parentOf };
}

function selectedSet(selected: Node | null, data: Graph): Set<string> | null {
  if (!selected) return null;
  if (selected.hub) {
    const s = new Set([selected.id]);
    for (const [child, parent] of data.parentOf) if (parent === selected.id) s.add(child);
    return s;
  }
  const parent = data.parentOf.get(selected.id);
  const s = new Set([selected.id]);
  if (parent) s.add(parent);
  return s;
}

function value(r: Row, m: Measure): number {
  return (m === "r" ? r.r : m === "s" ? r.s : r.pn) ?? 0;
}

/** Largest log10 value per measure, for scaling. */
function maxLogs(data: Graph): Record<Measure, number> {
  const out = { r: 0, s: 0, pn: 0 } as Record<Measure, number>;
  for (const n of data.nodes) {
    if (n.hub) continue;
    for (const m of ["r", "s", "pn"] as Measure[]) {
      out[m] = Math.max(out[m], Math.log10(value(n.row!, m) + 1));
    }
  }
  return out;
}

/** Star diameter in scene units: log scale, eased so mid-sized TLDs stay readable. */
function starScale(r: Row, m: Measure, maxLog: number): number {
  const t = maxLog ? Math.log10(value(r, m) + 1) / maxLog : 0;
  return 2 + 30 * t ** 2.6;
}

function focus(fg: ForceGraph3DInstance, n: Node) {
  const distance = n.hub ? 160 : 80;
  const { x = 0, y = 0, z = 0 } = n;
  const ratio = 1 + distance / Math.max(1, Math.hypot(x, y, z));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  fg.cameraPosition({ x: x * ratio, y: y * ratio, z: z * ratio }, { x, y, z }, reduced ? 0 : 1200);
}

function tooltip(n: Node): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  if (n.hub) return `<div class="gt"><b>${esc(n.name)}</b></div>`;
  const r = n.row!;
  const bits = [r.r != null ? `${fmtCount(r.r)} domains` : null, r.pn != null ? `${fmtUsd(r.pn)}/yr` : null]
    .filter(Boolean)
    .join(" · ");
  return `<div class="gt"><b>.${esc(r.l)}</b>${bits ? `<span>${esc(bits)}</span>` : ""}</div>`;
}

function hasWebgl(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
