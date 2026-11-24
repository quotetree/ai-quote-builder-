"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CalendarX, ChevronLeft, ChevronRight, Target } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { DonutChart, GroupedBarChart, type BarCluster } from "@/components/crm/charts";
import {
  EmptyState,
  MigrationNotice,
  Segmented,
  btnIcon,
  btnSecondary,
  selectClass,
  surface,
  text,
} from "@/components/crm/ui";
import { formatMoney, formatMoneyCompact } from "@/lib/crm/constants";
import {
  EXCLUDED_CATEGORIES,
  FORECAST_CATEGORIES,
  FORECAST_META,
  PIPELINE_CATEGORIES,
  bucketsFor,
  isPastDue,
  isUndated,
  periodFor,
  shiftAnchor,
  summarize,
  winRate,
  type DateRange,
  type ForecastFilter,
  type Granularity,
  type CategoryTotals,
} from "@/lib/crm/forecast";
import type { ForecastCategory } from "@/types/crm";

export interface ForecastDrill {
  filter: ForecastFilter;
  range?: DateRange | null;
  attention?: "past_due" | "undated";
}

type Metric = "amount" | "count";

const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
];

export default function ForecastView({ onDrill }: { onDrill: (drill: ForecastDrill) => void }) {
  const { opportunities, forecastReady, members, userId, ownerName } = useCrm();

  const [granularity, setGranularity] = useState<Granularity>("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const [metric, setMetric] = useState<Metric>("amount");
  const [owner, setOwner] = useState("all");
  const [showExcluded, setShowExcluded] = useState(false);

  const scoped = useMemo(
    () =>
      opportunities.filter((o) =>
        owner === "all" ? true : owner === "mine" ? o.owner_id === userId : o.owner_id === owner
      ),
    [opportunities, owner, userId]
  );

  const period = useMemo(() => periodFor(granularity, anchor), [granularity, anchor]);
  const summary = useMemo(() => summarize(scoped, period), [scoped, period]);
  const buckets = useMemo(() => bucketsFor(period), [period]);

  const value = (t: CategoryTotals) => (metric === "amount" ? t.amount : t.count);
  const fmt = (n: number) => (metric === "amount" ? formatMoney(n) : String(n));
  const fmtCompact = (n: number) => (metric === "amount" ? formatMoneyCompact(n) : String(Math.round(n)));

  const barCategories = showExcluded ? FORECAST_CATEGORIES.map((c) => c.value) : PIPELINE_CATEGORIES;
  const series = barCategories.map((c) => ({ key: c, label: FORECAST_META[c].label, color: FORECAST_META[c].color }));
  const clusters: BarCluster[] = useMemo(
    () =>
      buckets.map((b) => {
        const s = summarize(scoped, b);
        return {
          key: b.key,
          label: b.label,
          values: Object.fromEntries(
            FORECAST_CATEGORIES.map((c) => [c.value, metric === "amount" ? s[c.value].amount : s[c.value].count])
          ),
        };
      }),
    [buckets, scoped, metric]
  );

  const pipelineTotal = value(summary.pipeline);
  const donutSlices = PIPELINE_CATEGORIES.map((c) => ({
    key: c,
    label: FORECAST_META[c].label,
    color: FORECAST_META[c].color,
    value: value(summary[c]),
  }));

  const pastDue = useMemo(() => scoped.filter((o) => isPastDue(o)), [scoped]);
  const undated = useMemo(() => scoped.filter((o) => isUndated(o)), [scoped]);
  const rate = winRate(summary);
  const hasAnyProjects = opportunities.length > 0;

  const drill = (filter: ForecastFilter, range: DateRange | null = period) => onDrill({ filter, range });
  const pct = (n: number) => (pipelineTotal > 0 ? `${((n / pipelineTotal) * 100).toFixed(1)}%` : "—");

  const stepPeriod = (delta: number) => setAnchor((a) => shiftAnchor(granularity, a, delta));
  const isCurrent = period.start === periodFor(granularity, new Date()).start;

  return (
    <div>
      {!forecastReady && <MigrationNotice what="the pipeline forecast" />}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Segmented<Granularity>
          ariaLabel="Forecast period"
          value={granularity}
          onChange={(g) => {
            setGranularity(g);
            setAnchor(new Date());
          }}
          options={GRANULARITIES}
        />
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => stepPeriod(-1)} aria-label="Previous period" className={`${btnIcon} border border-gray-300 bg-white`}>
            <ChevronLeft size={15} />
          </button>
          <span className="min-w-[132px] text-center text-[13px] font-medium text-gray-900">{period.label}</span>
          <button type="button" onClick={() => stepPeriod(1)} aria-label="Next period" className={`${btnIcon} border border-gray-300 bg-white`}>
            <ChevronRight size={15} />
          </button>
        </div>
        {!isCurrent && (
          <button type="button" onClick={() => setAnchor(new Date())} className={btnSecondary}>
            {granularity === "month" ? "This month" : granularity === "quarter" ? "This quarter" : "This year"}
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <Segmented<Metric>
            ariaLabel="Measure"
            value={metric}
            onChange={setMetric}
            options={[
              { value: "amount", label: "$ Value" },
              { value: "count", label: "# Projects" },
            ]}
          />
          <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner" className={selectClass}>
            <option value="all">All owners</option>
            <option value="mine">My projects</option>
            {members
              .filter((m) => m.user_id !== userId)
              .map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {ownerName(m.user_id)}
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* KPI cards: click any to see those projects */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">
        <KpiCard
          label="Pipeline"
          sublabel="Won + forecasted + non-forecasted"
          value={fmt(pipelineTotal)}
          detail={`${summary.pipeline.count} project${summary.pipeline.count === 1 ? "" : "s"}${
            metric === "amount" && summary.pipeline.amount > 0 ? ` · ${formatMoneyCompact(summary.pipeline.weighted)} weighted` : ""
          }`}
          emphasized
          onClick={() => drill("pipeline")}
        />
        {FORECAST_CATEGORIES.map((c) => (
          <KpiCard
            key={c.value}
            label={c.label}
            color={c.color}
            sublabel={c.inPipeline ? undefined : "Not in pipeline"}
            value={fmt(value(summary[c.value]))}
            detail={
              c.inPipeline
                ? `${summary[c.value].count} project${summary[c.value].count === 1 ? "" : "s"} · ${pct(value(summary[c.value]))}`
                : `${summary[c.value].count} project${summary[c.value].count === 1 ? "" : "s"}`
            }
            onClick={() => drill(c.value)}
          />
        ))}
      </div>

      {!hasAnyProjects ? (
        <div className={surface.card}>
          <EmptyState
            icon={Target}
            title="No projects to forecast yet"
            description="Create a project, then set its forecast category and date from the project card."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 mb-4">
          {/* Bar chart */}
          <section className={`${surface.card} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div>
                <h2 className={text.sectionTitle}>
                  {granularity === "month" ? "By week" : "By month"} · {period.label}
                </h2>
                <p className={text.meta}>Click a bar to see those projects.</p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showExcluded}
                  onChange={(e) => setShowExcluded(e.target.checked)}
                  className="rounded border-gray-300 text-brand-green focus:ring-green-600"
                />
                Show stale &amp; expired
              </label>
            </div>
            <GroupedBarChart
              clusters={clusters}
              series={series}
              formatValue={fmt}
              formatTick={fmtCompact}
              onSelect={(key, cluster) => {
                const bucket = buckets.find((b) => b.key === cluster.key);
                drill(key as ForecastCategory, bucket ?? period);
              }}
            />
            <Legend items={series} onSelect={(key) => drill(key as ForecastCategory)} />
          </section>

          {/* Pie / donut */}
          <section className={`${surface.card} p-4`}>
            <h2 className={text.sectionTitle}>Pipeline mix · {period.label}</h2>
            <p className={`${text.meta} mb-3`}>Won, forecasted and non-forecasted. Click a slice to filter.</p>
            {pipelineTotal === 0 ? (
              <EmptyState title="Nothing in the pipeline for this period" description="Try another period, or set forecast dates on your projects." />
            ) : (
              <>
                <DonutChart
                  slices={donutSlices}
                  centerValue={fmtCompact(pipelineTotal)}
                  centerLabel={metric === "amount" ? "Total pipeline" : "Projects"}
                  onSelect={(key) => drill(key as ForecastCategory)}
                />
                <ul className="mt-4 space-y-2">
                  {PIPELINE_CATEGORIES.map((c) => (
                    <li key={c}>
                      <button
                        type="button"
                        onClick={() => drill(c)}
                        className="w-full flex items-center justify-between gap-3 px-2 py-1.5 -mx-2 rounded-md hover:bg-gray-50 text-left"
                      >
                        <span className="flex items-center gap-2 text-[13px] text-gray-900">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: FORECAST_META[c].color }} />
                          {FORECAST_META[c].label}
                        </span>
                        <span className="text-[13px] text-gray-900 tabular-nums">
                          {fmt(value(summary[c]))}
                          <span className="text-gray-400 ml-1.5 text-xs">{pct(value(summary[c]))}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-4 pt-3 border-t border-gray-100 space-y-1.5">
              {EXCLUDED_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => drill(c)}
                  className="w-full flex items-center justify-between gap-3 text-xs text-gray-500 hover:text-gray-900"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: FORECAST_META[c].color }} />
                    {FORECAST_META[c].label} (not in pipeline)
                  </span>
                  <span className="tabular-nums">
                    {fmt(value(summary[c]))} · {summary[c].count}
                  </span>
                </button>
              ))}
              <p className="flex items-center justify-between text-xs text-gray-500 pt-1">
                <span>Win rate (won ÷ won + stale)</span>
                <span className="tabular-nums text-gray-900 font-medium">{rate === null ? "—" : `${Math.round(rate * 100)}%`}</span>
              </p>
            </div>
          </section>
        </div>
      )}

      {/* Housekeeping that keeps the forecast trustworthy */}
      {(pastDue.length > 0 || undated.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pastDue.length > 0 && (
            <AttentionCard
              icon={<AlertTriangle size={15} className="text-amber-600" />}
              title={`${pastDue.length} open project${pastDue.length === 1 ? "" : "s"} past the forecast date`}
              detail={`${formatMoney(pastDue.reduce((s, o) => s + o.amount, 0))} · update the date or the forecast`}
              onClick={() => onDrill({ filter: "pipeline", range: null, attention: "past_due" })}
            />
          )}
          {undated.length > 0 && (
            <AttentionCard
              icon={<CalendarX size={15} className="text-gray-500" />}
              title={`${undated.length} open project${undated.length === 1 ? "" : "s"} with no forecast date`}
              detail="These can't appear in any period until they have a date"
              onClick={() => onDrill({ filter: "pipeline", range: null, attention: "undated" })}
            />
          )}
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  sublabel,
  value,
  detail,
  color,
  emphasized,
  onClick,
}: {
  label: string;
  sublabel?: string;
  value: string;
  detail: string;
  color?: string;
  emphasized?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left px-3.5 py-3 rounded-lg border transition-colors hover:border-gray-400 ${
        emphasized ? "bg-gray-900 border-gray-900 text-white hover:border-gray-700" : "bg-white border-gray-200"
      }`}
    >
      <span className={`flex items-center gap-1.5 text-xs ${emphasized ? "text-gray-300" : "text-gray-500"}`}>
        {color && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />}
        {label}
      </span>
      <span className={`block mt-1 text-lg font-medium tabular-nums leading-6 ${emphasized ? "text-white" : "text-gray-900"}`}>
        {value}
      </span>
      <span className={`block text-[11px] mt-0.5 ${emphasized ? "text-gray-400" : "text-gray-500"}`}>{detail}</span>
      {sublabel && <span className={`block text-[11px] ${emphasized ? "text-gray-500" : "text-gray-400"}`}>{sublabel}</span>}
    </button>
  );
}

function Legend({
  items,
  onSelect,
}: {
  items: { key: string; label: string; color: string }[];
  onSelect: (key: string) => void;
}) {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-2">
      {items.map((i) => (
        <li key={i.key}>
          <button type="button" onClick={() => onSelect(i.key)} className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: i.color }} />
            {i.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

function AttentionCard({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-2.5 text-left px-3.5 py-3 rounded-lg border border-gray-200 bg-white hover:border-gray-400 transition-colors"
    >
      <span className="mt-0.5 flex-shrink-0">{icon}</span>
      <span>
        <span className="block text-[13px] font-medium text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500">{detail}</span>
      </span>
    </button>
  );
}
