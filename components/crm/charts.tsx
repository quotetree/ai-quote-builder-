"use client";

import { useState } from "react";

/* Small dependency-free SVG charts for the forecast view. */

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface BarCluster {
  key: string;
  label: string;
  /** series key → value */
  values: Record<string, number>;
}

/** Rounds a max value up to a "nice" axis maximum and returns evenly spaced ticks. */
function niceScale(max: number, tickCount = 4): { max: number; ticks: number[] } {
  if (max <= 0) return { max: 1, ticks: [0, 1] };
  const rough = max / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const residual = rough / magnitude;
  const step = (residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10) * magnitude;
  const niceMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= niceMax + step / 1000; v += step) ticks.push(v);
  return { max: niceMax, ticks };
}

const W = 720;
const H = 288;
const M = { top: 12, right: 8, bottom: 30, left: 52 };

export function GroupedBarChart({
  clusters,
  series,
  formatValue,
  formatTick,
  onSelect,
}: {
  clusters: BarCluster[];
  series: ChartSeries[];
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
  onSelect?: (seriesKey: string, cluster: BarCluster) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const dataMax = Math.max(0, ...clusters.flatMap((c) => series.map((s) => c.values[s.key] ?? 0)));
  const { max, ticks } = niceScale(dataMax);
  const clusterW = plotW / Math.max(1, clusters.length);
  const barW = Math.min(40, (clusterW * 0.74) / Math.max(1, series.length));
  const groupW = barW * series.length;
  const y = (v: number) => M.top + plotH - (v / max) * plotH;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Pipeline by forecast category">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="#eef0f2" strokeWidth={1} />
          <text x={M.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#8a919c">
            {formatTick(t)}
          </text>
        </g>
      ))}
      <line x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} stroke="#d5d9de" strokeWidth={1} />

      {clusters.map((cluster, ci) => {
        const cx = M.left + clusterW * ci + clusterW / 2;
        return (
          <g key={cluster.key}>
            {series.map((s, si) => {
              const value = cluster.values[s.key] ?? 0;
              const id = `${cluster.key}:${s.key}`;
              const h = (value / max) * plotH;
              const x = cx - groupW / 2 + si * barW;
              return (
                <g key={s.key}>
                  {value > 0 && (
                    <rect
                      x={x + 0.5}
                      y={y(value)}
                      width={Math.max(1, barW - 1)}
                      height={h}
                      rx={1.5}
                      fill={s.color}
                      opacity={hover && hover !== id ? 0.55 : 1}
                      className={onSelect ? "cursor-pointer" : undefined}
                      onMouseEnter={() => setHover(id)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => onSelect?.(s.key, cluster)}
                    >
                      <title>{`${s.label} · ${cluster.label}: ${formatValue(value)}`}</title>
                    </rect>
                  )}
                </g>
              );
            })}
            <text x={cx} y={H - 10} textAnchor="middle" fontSize={11} fill="#5b6270">
              {cluster.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface DonutSlice extends ChartSeries {
  value: number;
}

const R = 84;
const STROKE = 28;
const C = 2 * Math.PI * R;

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  onSelect,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  onSelect?: (key: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  let offset = 0;

  return (
    <svg viewBox="0 0 220 220" className="w-full max-w-[220px] h-auto mx-auto" role="img" aria-label="Pipeline mix">
      <g transform="rotate(-90 110 110)">
        <circle cx={110} cy={110} r={R} fill="none" stroke="#f1f3f5" strokeWidth={STROKE} />
        {total > 0 &&
          slices
            .filter((s) => s.value > 0)
            .map((s) => {
              const frac = s.value / total;
              const dash = Math.max(0, frac * C - (slices.filter((x) => x.value > 0).length > 1 ? 1.5 : 0));
              const dashOffset = -offset * C;
              offset += frac;
              return (
                <circle
                  key={s.key}
                  cx={110}
                  cy={110}
                  r={R}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={hover === s.key ? STROKE + 4 : STROKE}
                  strokeDasharray={`${dash} ${C - dash}`}
                  strokeDashoffset={dashOffset}
                  className={onSelect ? "cursor-pointer transition-all" : "transition-all"}
                  onMouseEnter={() => setHover(s.key)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect?.(s.key)}
                >
                  <title>{`${s.label}: ${Math.round(frac * 100)}%`}</title>
                </circle>
              );
            })}
      </g>
      <text x={110} y={108} textAnchor="middle" fontSize={20} fontWeight={600} fill="#111827">
        {centerValue}
      </text>
      <text x={110} y={128} textAnchor="middle" fontSize={11} fill="#6b7280">
        {centerLabel}
      </text>
    </svg>
  );
}
