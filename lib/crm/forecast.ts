import type { CrmOpportunity, ForecastCategory, StageKind } from "@/types/crm";

/* ════════════════════════════════════════════════════════════════════════════
 * Pipeline forecast: categories, periods and roll-ups.
 *
 * Definitions (see supabase/migrations/20261125000000_crm_forecast_and_tasks.sql):
 *   Pipeline = Won + Forecasted + Non-forecasted. Stale and Expired are NOT in the pipeline.
 *   A project's forecast date is its `close_date` column.
 * ══════════════════════════════════════════════════════════════════════════ */

export interface ForecastCategoryMeta {
  value: ForecastCategory;
  label: string;
  /** One-line explanation shown in the picker and chart tooltips. */
  description: string;
  /** What the date means for this category. */
  dateLabel: string;
  color: string;
  inPipeline: boolean;
}

export const FORECAST_CATEGORIES: ForecastCategoryMeta[] = [
  {
    value: "forecasted",
    label: "Forecasted",
    description: "We expect this to close this month.",
    dateLabel: "Expected close",
    color: "#2f7de1",
    inPipeline: true,
  },
  {
    value: "non_forecasted",
    label: "Non-forecasted",
    description: "Open, but we don't expect it to close this month.",
    dateLabel: "Expected close",
    color: "#f0b429",
    inPipeline: true,
  },
  {
    value: "won",
    label: "Won",
    description: "The customer approved it to move forward.",
    dateLabel: "Date won",
    color: "#2d5a47",
    inPipeline: true,
  },
  {
    value: "stale",
    label: "Stale",
    description: "Disqualified. Not moving forward.",
    dateLabel: "Date disqualified",
    color: "#e5484d",
    inPipeline: false,
  },
  {
    value: "expired",
    label: "Expired",
    description: "The quote is void or no longer applicable.",
    dateLabel: "Date expired",
    color: "#98a2b3",
    inPipeline: false,
  },
];

export const FORECAST_META: Record<ForecastCategory, ForecastCategoryMeta> = Object.fromEntries(
  FORECAST_CATEGORIES.map((c) => [c.value, c])
) as Record<ForecastCategory, ForecastCategoryMeta>;

export const PIPELINE_CATEGORIES: ForecastCategory[] = FORECAST_CATEGORIES.filter((c) => c.inPipeline).map((c) => c.value);
export const EXCLUDED_CATEGORIES: ForecastCategory[] = FORECAST_CATEGORIES.filter((c) => !c.inPipeline).map((c) => c.value);

/** A category, the whole pipeline, or everything. Used by the projects filter. */
export type ForecastFilter = "all" | "pipeline" | ForecastCategory;

export const FORECAST_FILTER_OPTIONS: { value: ForecastFilter; label: string }[] = [
  { value: "all", label: "All forecasts" },
  { value: "pipeline", label: "Pipeline (won + forecasted + non-forecasted)" },
  ...FORECAST_CATEGORIES.map((c) => ({ value: c.value as ForecastFilter, label: c.label })),
];

export function isInPipeline(category: ForecastCategory): boolean {
  return FORECAST_META[category]?.inPipeline ?? false;
}

export function matchesForecastFilter(category: ForecastCategory, filter: ForecastFilter): boolean {
  if (filter === "all") return true;
  if (filter === "pipeline") return isInPipeline(category);
  return category === filter;
}

/** Rows from before the forecast migration have no category; derive one from the stage status. */
export function deriveCategoryFromStatus(status: CrmOpportunity["status"]): ForecastCategory {
  if (status === "won") return "won";
  if (status === "lost") return "stale";
  return "non_forecasted";
}

// ── Dates (all local-time, "YYYY-MM-DD") ─────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseISODate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function endOfMonthISO(date: Date, monthOffset = 0): string {
  return toISODate(new Date(date.getFullYear(), date.getMonth() + monthOffset + 1, 0));
}

function sameMonth(a: string, b: Date): boolean {
  const d = parseISODate(a);
  return d.getFullYear() === b.getFullYear() && d.getMonth() === b.getMonth();
}

/** Days from today to `date` (negative when past). */
export function daysFromToday(date: string, today: string = todayISO()): number {
  const ms = parseISODate(date).getTime() - parseISODate(today).getTime();
  return Math.round(ms / 86_400_000);
}

// ── Periods ──────────────────────────────────────────────────────────────────

export type Granularity = "month" | "quarter" | "year";

export interface Period {
  granularity: Granularity;
  start: string;
  end: string;
  label: string;
}

/** A labelled date range, used to carry a chart click into the projects list. */
export interface DateRange {
  start: string;
  end: string;
  label: string;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function periodFor(granularity: Granularity, anchor: Date): Period {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  if (granularity === "month") {
    return {
      granularity,
      start: toISODate(new Date(y, m, 1)),
      end: toISODate(new Date(y, m + 1, 0)),
      label: `${MONTHS_LONG[m]} ${y}`,
    };
  }
  if (granularity === "quarter") {
    const q = Math.floor(m / 3);
    return {
      granularity,
      start: toISODate(new Date(y, q * 3, 1)),
      end: toISODate(new Date(y, q * 3 + 3, 0)),
      label: `Q${q + 1} ${y}`,
    };
  }
  return { granularity, start: `${y}-01-01`, end: `${y}-12-31`, label: String(y) };
}

export function shiftAnchor(granularity: Granularity, anchor: Date, delta: number): Date {
  if (granularity === "month") return new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
  if (granularity === "quarter") return new Date(anchor.getFullYear(), anchor.getMonth() + delta * 3, 1);
  return new Date(anchor.getFullYear() + delta, anchor.getMonth(), 1);
}

export interface Bucket extends DateRange {
  key: string;
}

/** The clusters shown along the bar chart's x axis: weeks of a month, months of a quarter / year. */
export function bucketsFor(period: Period): Bucket[] {
  const start = parseISODate(period.start);
  const y = start.getFullYear();
  const m = start.getMonth();

  if (period.granularity === "month") {
    const lastDay = new Date(y, m + 1, 0).getDate();
    const buckets: Bucket[] = [];
    for (let from = 1; from <= lastDay; from += 7) {
      const to = Math.min(from + 6, lastDay);
      buckets.push({
        key: `${y}-${pad(m + 1)}-${pad(from)}`,
        start: toISODate(new Date(y, m, from)),
        end: toISODate(new Date(y, m, to)),
        label: from === to ? `${MONTHS_SHORT[m]} ${from}` : `${MONTHS_SHORT[m]} ${from}–${to}`,
      });
    }
    return buckets;
  }

  const monthCount = period.granularity === "quarter" ? 3 : 12;
  return Array.from({ length: monthCount }, (_, i) => {
    const bm = m + i;
    const first = new Date(y, bm, 1);
    return {
      key: `${first.getFullYear()}-${pad(first.getMonth() + 1)}`,
      start: toISODate(first),
      end: toISODate(new Date(y, bm + 1, 0)),
      label: MONTHS_SHORT[first.getMonth()],
    };
  });
}

export function inRange(date: string | null | undefined, range: { start: string; end: string }): boolean {
  if (!date) return false;
  const d = date.slice(0, 10);
  return d >= range.start && d <= range.end;
}

// ── Roll-ups ─────────────────────────────────────────────────────────────────

export interface CategoryTotals {
  count: number;
  amount: number;
  /** amount × win probability (won deals count in full). */
  weighted: number;
}

export type ForecastSummary = Record<ForecastCategory, CategoryTotals> & {
  pipeline: CategoryTotals;
};

const emptyTotals = (): CategoryTotals => ({ count: 0, amount: 0, weighted: 0 });

export function weightedAmount(opp: Pick<CrmOpportunity, "amount" | "probability" | "forecast_category">): number {
  if (opp.forecast_category === "won") return opp.amount;
  return opp.amount * ((opp.probability ?? 0) / 100);
}

export function summarize(opps: CrmOpportunity[], range?: { start: string; end: string } | null): ForecastSummary {
  const out: ForecastSummary = {
    forecasted: emptyTotals(),
    non_forecasted: emptyTotals(),
    won: emptyTotals(),
    stale: emptyTotals(),
    expired: emptyTotals(),
    pipeline: emptyTotals(),
  };
  for (const o of opps) {
    if (range && !inRange(o.close_date, range)) continue;
    const bucket = out[o.forecast_category];
    if (!bucket) continue;
    const weighted = weightedAmount(o);
    bucket.count += 1;
    bucket.amount += o.amount;
    bucket.weighted += weighted;
    if (isInPipeline(o.forecast_category)) {
      out.pipeline.count += 1;
      out.pipeline.amount += o.amount;
      out.pipeline.weighted += weighted;
    }
  }
  return out;
}

/** Won ÷ (won + stale) by count, or null when nothing has been decided yet. */
export function winRate(summary: ForecastSummary): number | null {
  const decided = summary.won.count + summary.stale.count;
  return decided === 0 ? null : summary.won.count / decided;
}

/** Open projects (forecasted / non-forecasted) whose date has already passed. */
export function isPastDue(opp: Pick<CrmOpportunity, "forecast_category" | "close_date">, today: string = todayISO()): boolean {
  return (
    (opp.forecast_category === "forecasted" || opp.forecast_category === "non_forecasted") &&
    !!opp.close_date &&
    opp.close_date.slice(0, 10) < today
  );
}

/** Open projects with no forecast date: they can't appear in any period. */
export function isUndated(opp: Pick<CrmOpportunity, "forecast_category" | "close_date">): boolean {
  return (opp.forecast_category === "forecasted" || opp.forecast_category === "non_forecasted") && !opp.close_date;
}

// ── Keeping stage, category and date consistent ──────────────────────────────

export interface ForecastPatch {
  forecast_category?: ForecastCategory;
  close_date?: string | null;
}

/**
 * What the forecast should become when a project moves into a stage of `kind`.
 * Closed-won stage → Won, closed-lost stage → Stale, and leaving a closed stage puts
 * the project back to Non-forecasted. Moving between open stages changes nothing.
 */
export function forecastPatchForStage(
  before: Pick<CrmOpportunity, "forecast_category" | "close_date">,
  kind: StageKind,
  today: string = todayISO()
): ForecastPatch {
  if (kind === "won") {
    if (before.forecast_category === "won") return {};
    return { forecast_category: "won", close_date: today };
  }
  if (kind === "lost") {
    if (before.forecast_category === "stale") return {};
    return { forecast_category: "stale", close_date: today };
  }
  if (before.forecast_category === "won" || before.forecast_category === "stale") {
    return { forecast_category: "non_forecasted", close_date: null };
  }
  return {};
}

/** The stage kind a category implies, or null when any open stage will do. */
export function stageKindForCategory(category: ForecastCategory): StageKind {
  if (category === "won") return "won";
  if (category === "stale") return "lost";
  return "open";
}

/**
 * Picking a category also picks a sensible date so the project always lands in a period:
 *   Won / Stale / Expired → today (unless it already has a past date)
 *   Forecasted            → this month (keeps the date if it's already in this month)
 *   Non-forecasted        → a later month (keeps the date if it's already in a future month)
 */
export function defaultDateFor(
  category: ForecastCategory,
  current: string | null,
  now: Date = new Date()
): string | null {
  const today = toISODate(now);
  switch (category) {
    case "won":
    case "stale":
    case "expired":
      return current && current.slice(0, 10) <= today ? current.slice(0, 10) : today;
    case "forecasted":
      return current && sameMonth(current, now) ? current.slice(0, 10) : endOfMonthISO(now);
    case "non_forecasted":
      return current && current.slice(0, 10) > endOfMonthISO(now) ? current.slice(0, 10) : endOfMonthISO(now, 1);
  }
}

/** Friendly relative label for a date: "Today", "Tomorrow", "In 5 days", "3 days overdue". */
export function relativeDayLabel(date: string, today: string = todayISO()): string {
  const diff = daysFromToday(date, today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1) return `In ${diff} days`;
  return `${-diff} days overdue`;
}
