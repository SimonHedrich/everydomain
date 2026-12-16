/**
 * Price vs size: every priced TLD with known registrations on log-log axes, coloured by kind.
 * Answers "who charges a lot for little use?" – top-left is expensive and small.
 */
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { fmtCount, fmtUsd, KIND_COLOR } from "../lib/rows";

export interface Point {
  t: string;
  l: string;
  k: string;
  r: number;
  p: number;
}

const KIND_NAME: Record<string, string> = {
  generic: "Generic",
  country: "Country code",
  sponsored: "Sponsored",
};

export default function PriceScatter({ points }: { points: Point[] }) {
  const kinds = ["generic", "country", "sponsored"].filter((k) => points.some((p) => p.k === k));
  return (
    <figure className="scatter">
      <div className="scatter-legend" aria-hidden="true">
        {kinds.map((k) => (
          <span key={k} className="kind" data-kind={k}>
            {KIND_NAME[k]}
          </span>
        ))}
      </div>
      <div style={{ width: "100%", height: 460 }}>
        <ResponsiveContainer>
          <ScatterChart margin={{ top: 8, right: 16, bottom: 28, left: 8 }}>
            <CartesianGrid stroke="#222838" strokeDasharray="0" />
            <XAxis
              type="number"
              dataKey="r"
              scale="log"
              domain={[10, 300_000_000]}
              ticks={[10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000]}
              allowDataOverflow
              tickFormatter={(v) => fmtCount(v)}
              stroke="#868a99"
              tick={{ fontSize: 12, fill: "#868a99" }}
              label={{ value: "Registered domains (log)", position: "bottom", offset: 8, fill: "#868a99", fontSize: 12 }}
            />
            <YAxis
              type="number"
              dataKey="p"
              scale="log"
              domain={[1, 3_000]}
              ticks={[1, 3, 10, 30, 100, 300, 1_000, 3_000]}
              allowDataOverflow
              tickFormatter={(v) => `$${v.toLocaleString("en")}`}
              stroke="#868a99"
              tick={{ fontSize: 12, fill: "#868a99" }}
              width={56}
            />
            <ZAxis range={[36, 36]} />
            <Tooltip
              cursor={{ stroke: "#2f3648" }}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as Point | undefined;
                if (!p) return null;
                return (
                  <div className="gt">
                    <b>.{p.l}</b>
                    <span>
                      {fmtCount(p.r)} domains · {fmtUsd(p.p)}/yr
                    </span>
                  </div>
                );
              }}
            />
            {kinds.map((k) => (
              <Scatter
                key={k}
                name={k}
                data={points.filter((p) => p.k === k)}
                fill={KIND_COLOR[k]}
                fillOpacity={0.78}
                isAnimationActive={false}
                stroke="#06070b"
                strokeWidth={1}
                onClick={(p: { payload?: Point }) => {
                  if (p.payload) window.location.href = `/tld/${p.payload.t}/`;
                }}
                style={{ cursor: "pointer" }}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
