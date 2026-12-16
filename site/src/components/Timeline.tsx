/** TLDs added to the root zone per year (still active), stacked by kind. */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KIND_COLOR } from "../lib/rows";

export interface YearRow {
  year: number;
  generic: number;
  brand: number;
  country: number;
  sponsored: number;
}
const KIND_NAME: Record<string, string> = {
  generic: "Generic",
  brand: "Brand",
  country: "Country code",
  sponsored: "Sponsored",
};

export default function Timeline({ rows }: { rows: YearRow[] }) {
  const keys = ["generic", "brand", "country", "sponsored"] as const;
  return (
    <figure>
      <div className="scatter-legend" aria-hidden="true">
        {keys.map((k) => (
          <span key={k} className="kind" data-kind={k}>
            {KIND_NAME[k]}
          </span>
        ))}
      </div>
      <div style={{ width: "100%", height: 300 }}>
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
            <CartesianGrid stroke="#222838" vertical={false} />
            <XAxis dataKey="year" stroke="#868a99" tick={{ fontSize: 12, fill: "#868a99" }} interval="preserveStartEnd" />
            <YAxis stroke="#868a99" tick={{ fontSize: 12, fill: "#868a99" }} width={40} />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                return (
                  <div className="gt">
                    <b>{label}</b>
                    {payload.filter((p) => Number(p.value) > 0).map((p) => (
                      <span key={String(p.dataKey)}>
                        {KIND_NAME[String(p.dataKey)]}: {p.value}
                      </span>
                    ))}
                  </div>
                );
              }}
            />
            {keys.map((k, i) => (
              <Bar key={k} dataKey={k} stackId="a" fill={KIND_COLOR[k]} stroke="#06070b" strokeWidth={1}
                radius={i === keys.length - 1 ? [3, 3, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
