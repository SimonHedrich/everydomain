/**
 * The side panel (bottom sheet on phones) for the TLD selected in the overview chart.
 * Shows the slim row at once, then loads /data/tld/<tld>.json for the full record:
 * registrations, every price, top sites, who runs it, who may register, checked names, sales.
 */
import { useEffect, useRef, useState } from "react";
import type { NameResult, Sale, Tld } from "../lib/data";
import { KIND_COLOR, fmtCount, fmtPct, fmtUsd, type Row } from "../lib/rows";
import InfoDot from "./InfoDot.tsx";

type Detail = Tld & {
  operator: { name: string; slug: string; tlds: number } | null;
  names: (NameResult & { name: string })[];
  sales: Sale[];
};

const cache = new Map<string, Promise<Detail>>();
const load = (t: string) => {
  if (!cache.has(t)) {
    cache.set(
      t,
      fetch(`/data/tld/${t}.json`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }),
    );
  }
  return cache.get(t)!;
};

const KIND_TEXT: Record<string, string> = {
  generic: "Generic",
  country: "Country code",
  sponsored: "Sponsored",
  brand: "Brand",
  special: "Special-use",
  test: "Test",
};
const ACCESS_TEXT: Record<string, string> = {
  open: "Open to all",
  partial: "Open with conditions",
  restricted: "Restricted",
  closed: "Closed – brand only",
  none: "Not registrable",
  unknown: "Not classified yet",
};
const STATUS_TEXT: Record<string, string> = {
  available: "not registered",
  reserved: "held by registry",
  for_sale: "for sale",
  parked: "parked",
  in_use: "in use",
  registered: "registered",
  unknown: "unsure",
};

const full = new Intl.NumberFormat("en");
function month(iso: string | null | undefined) {
  if (!iso) return "–";
  const [y, m] = iso.split("-").map(Number);
  return m
    ? new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" })
    : String(y);
}

export default function DetailPanel({ row, onClose }: { row: Row; onClose: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    setD(null);
    setErr(false);
    load(row.t).then(
      (x) => live && setD(x),
      () => live && setErr(true),
    );
    ref.current?.scrollTo({ top: 0 });
    return () => {
      live = false;
    };
  }, [row.t]);

  const reg = d?.registrations;
  const pb = d?.prices?.porkbun;
  const cf = d?.prices?.cloudflare;
  const pop = d?.popularity;
  const kind = row.k === "test" ? "special" : row.k;

  return (
    <aside className="panel" ref={ref} aria-label={`Details for .${row.l}`}>
      <header className="panel-head">
        <p className="panel-kind">
          <span className="sw" style={{ background: KIND_COLOR[kind] }} />
          {KIND_TEXT[row.k]}
          {row.c && <> · {row.c}</>}
        </p>
        <button type="button" className="panel-close" onClick={onClose} aria-label="Close details">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        <h2 className="panel-title">.{row.l}</h2>
        {row.i && <p className="faint data">{row.t}</p>}
        {d?.manager && <p className="panel-sub">Managed by {d.manager}</p>}
      </header>

      <div className="figs">
        <div className="fig">
          <p className="fig-label">
            Registered
            <InfoDot label="About the registration figure">
              {reg ? (
                <>
                  <p>
                    {full.format(reg.count)} domains, {month(reg.as_of)}.
                  </p>
                  <dl className="pop-dl">
                    <dt>Source</dt>
                    <dd>
                      {reg.source === "icann_reports"
                        ? "ICANN monthly registry report"
                        : reg.source_kind === "aggregator"
                          ? "Aggregator estimate"
                          : "Registry"}
                    </dd>
                    {reg.count_year_before != null && (
                      <>
                        <dt>A year before</dt>
                        <dd>{full.format(reg.count_year_before)}</dd>
                      </>
                    )}
                    {reg.adds != null && (
                      <>
                        <dt>Added / deleted</dt>
                        <dd>
                          {full.format(reg.adds)} / {full.format(reg.deletes ?? 0)} that month
                        </dd>
                      </>
                    )}
                    {reg.registrars != null && (
                      <>
                        <dt>Registrars</dt>
                        <dd>{reg.registrars} hold names</dd>
                      </>
                    )}
                  </dl>
                  {reg.note && <p className="faint">{reg.note}</p>}
                </>
              ) : (
                <p>
                  No public figure.{" "}
                  {row.k === "country"
                    ? "Many country registries don't publish their size."
                    : "ICANN reports have no row for it."}
                </p>
              )}
            </InfoDot>
          </p>
          <p className="fig-val">{row.r != null ? fmtCount(row.r) : "–"}</p>
          {row.g != null && <p className={row.g >= 0 ? "up" : "down"}>{fmtPct(row.g)} in a year</p>}
          {row.re && <p className="faint">estimate</p>}
        </div>

        <div className="fig">
          <p className="fig-label">
            Renewal / yr
            <InfoDot label="All prices">
              {pb || cf ? (
                <>
                  <table className="pop-table">
                    <thead>
                      <tr>
                        <th />
                        <th>Porkbun</th>
                        <th>Cloudflare</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th>First year</th>
                        <td>{fmtUsd(pb?.registration ?? null)}</td>
                        <td>{fmtUsd(cf?.registration ?? null)}</td>
                      </tr>
                      <tr>
                        <th>Renewal</th>
                        <td>{fmtUsd(pb?.renewal ?? null)}</td>
                        <td>{fmtUsd(cf?.renewal ?? null)}</td>
                      </tr>
                      <tr>
                        <th>Transfer</th>
                        <td>{fmtUsd(pb?.transfer ?? null)}</td>
                        <td>{fmtUsd(cf?.transfer ?? null)}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="faint">
                    Cloudflare sells at cost, so its price is close to the registry's wholesale fee. Premium names cost
                    more.
                  </p>
                </>
              ) : (
                <p>{row.k === "brand" ? "Not sold – only the brand owner registers here." : "Neither Porkbun nor Cloudflare sells it."}</p>
              )}
            </InfoDot>
          </p>
          <p className="fig-val">{row.pn != null ? fmtUsd(row.pn) : "–"}</p>
          {row.pr != null && row.pn != null && Math.abs(row.pr - row.pn) > 0.01 && (
            <p className="faint">{fmtUsd(row.pr)} first year</p>
          )}
        </div>

        <div className="fig">
          <p className="fig-label">
            Top sites
            <InfoDot label="About top sites">
              <p>Websites on this ending in the Tranco top-million list.</p>
              {pop && (
                <dl className="pop-dl">
                  <dt>Top 1,000</dt>
                  <dd>{full.format(pop.top_1000)}</dd>
                  <dt>Top 10,000</dt>
                  <dd>{full.format(pop.top_10000)}</dd>
                  <dt>Top 100,000</dt>
                  <dd>{full.format(pop.top_100000)}</dd>
                  <dt>Top 1,000,000</dt>
                  <dd>{full.format(pop.top_1000000)}</dd>
                </dl>
              )}
            </InfoDot>
          </p>
          <p className="fig-val">{fmtCount(row.s)}</p>
        </div>
      </div>

      {pop && pop.best.length > 0 && (
        <p className="best">
          <span className="faint">Highest ranked </span>
          {pop.best.map(([rank, dom], i) => (
            <span key={dom}>
              {i > 0 && " · "}
              <span className="data">{dom}</span> <span className="faint">#{full.format(rank)}</span>
            </span>
          ))}
        </p>
      )}

      {err && <p className="faint">Couldn't load the details.</p>}

      <section className="psec">
        <h3>
          Who runs it
          <InfoDot label="Operator, manager and back-end">
            <p>
              <strong>Operator</strong>: the company behind the registry. <strong>Manager</strong>: the entity on
              IANA's record, often a shell company. <strong>Back-end</strong>: who runs the registry's systems.
            </p>
          </InfoDot>
        </h3>
        <dl className="kv">
          <dt>Operator</dt>
          <dd>
            {d?.operator ? (
              <a href={`/operators/${d.operator.slug}/`}>
                {d.operator.name}
                {d.operator.tlds > 1 && <span className="faint"> · {d.operator.tlds} TLDs</span>}
              </a>
            ) : (
              row.o ?? "–"
            )}
          </dd>
          <dt>Back-end</dt>
          <dd>{row.b ?? "–"}</dd>
          {d?.website && (
            <>
              <dt>Registry</dt>
              <dd>
                <a href={d.website} rel="nofollow">
                  {d.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                </a>
              </dd>
            </>
          )}
          <dt>Since</dt>
          <dd>{d?.delegated?.slice(0, 4) ?? (row.k === "country" ? "before 2000" : "–")}</dd>
        </dl>
      </section>

      <section className="psec">
        <h3>
          Who may register
          {d?.policy.source_url && (
            <InfoDot label="Policy source">
              <p>
                From the registry's policy.{" "}
                <a href={d.policy.source_url} rel="nofollow">
                  Source
                </a>
              </p>
              {d.policy.local_presence && <p>Local presence: {d.policy.local_presence}</p>}
              {d.policy.direct_second_level && <p>Direct second-level: {d.policy.direct_second_level}</p>}
            </InfoDot>
          )}
        </h3>
        <p className="access" data-access={row.a}>
          {ACCESS_TEXT[row.a]}
        </p>
        {d?.policy.note && <p className="muted">{d.policy.note}</p>}
        {d?.policy.fact && <p className="muted">{d.policy.fact}</p>}
      </section>

      {d && d.names.length > 0 && (
        <section className="psec">
          <h3>
            Sought-after names
            <InfoDot label="How names are checked">
              <p>
                Checked over RDAP and DNS. <em>For sale</em>: name servers point to a marketplace.{" "}
                <em>Unsure</em>: the registry didn't answer clearly.
              </p>
            </InfoDot>
          </h3>
          <ul className="pnames">
            {d.names.slice(0, 8).map((n) => (
              <li key={n.name} data-status={n.status}>
                <span className="data">{n.name}</span>
                <span className="faint">
                  {STATUS_TEXT[n.status]}
                  {n.condition && " · with conditions"}
                </span>
              </li>
            ))}
          </ul>
          {d.names.length > 8 && (
            <p className="faint more-names">
              {d.names.length - 8} more on the <a href={`/tld/${row.t}/`}>full page</a>
            </p>
          )}
        </section>
      )}

      {d && d.sales.length > 0 && (
        <section className="psec">
          <h3>Record sales</h3>
          <ul className="psales">
            {d.sales.map((s) => (
              <li key={s.domain}>
                <span className="data">{s.domain}</span>
                <span>
                  {fmtUsd(s.price_usd).replace(/\.00$/, "")}
                  {s.year && <span className="faint"> · {s.year}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <a className="panel-more" href={`/tld/${row.t}/`}>
        Full page for .{row.l}
      </a>
    </aside>
  );
}
