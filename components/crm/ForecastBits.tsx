"use client";

import { AlertTriangle } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { DetailRow, DetailSection, EditableField } from "@/components/crm/detail";
import { text } from "@/components/crm/ui";
import { formatDate } from "@/lib/crm/constants";
import {
  FORECAST_CATEGORIES,
  FORECAST_META,
  defaultDateFor,
  isPastDue,
  relativeDayLabel,
} from "@/lib/crm/forecast";
import type { CrmOpportunity, ForecastCategory } from "@/types/crm";

/** Small colored dot + label, e.g. ● Forecasted. */
export function ForecastPill({ category, className = "" }: { category: ForecastCategory; className?: string }) {
  const meta = FORECAST_META[category];
  if (!meta) return null;
  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 h-5 px-1.5 text-[11px] font-medium rounded bg-gray-100 text-gray-700 whitespace-nowrap ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: meta.color }} />
      {meta.label}
    </span>
  );
}

/**
 * "Forecast" section of the project card: pick the forecast category and the date for it.
 * Won / Stale also move the project to a matching closed stage, and leaving them reopens it.
 */
export function ForecastSection({ opp }: { opp: CrmOpportunity }) {
  const { updateOpportunity, forecastReady, stageById } = useCrm();
  const meta = FORECAST_META[opp.forecast_category];
  const pastDue = isPastDue(opp);

  const choose = async (category: ForecastCategory) => {
    if (category === opp.forecast_category) return;
    try {
      await updateOpportunity(opp.id, {
        forecast_category: category,
        close_date: defaultDateFor(category, opp.close_date),
      });
      toast.success(`Marked ${FORECAST_META[category].label.toLowerCase()}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const stageName = stageById(opp.stage_id)?.name;

  return (
    <DetailSection title="Forecast">
      <div className="flex flex-wrap gap-1.5 py-1" role="radiogroup" aria-label="Forecast category">
        {FORECAST_CATEGORIES.map((c) => {
          const active = c.value === opp.forecast_category;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!forecastReady}
              title={c.description}
              onClick={() => void choose(c.value)}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium rounded-md border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                active
                  ? "border-gray-900 bg-gray-900 text-white"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: c.color }} />
              {c.label}
            </button>
          );
        })}
      </div>
      {!forecastReady && (
        <p className="text-xs text-amber-700 mb-1">
          Forecast editing needs the one-time database setup (see the Forecast page for details).
        </p>
      )}
      <p className={`${text.meta} mb-1`}>
        {meta.description}
        {meta.inPipeline ? " Counts toward the pipeline." : " Not counted in the pipeline."}
        {stageName && (opp.forecast_category === "won" || opp.forecast_category === "stale") ? ` Stage: ${stageName}.` : ""}
      </p>

      <EditableField
        label={meta.dateLabel}
        type="date"
        value={opp.close_date}
        display={opp.close_date ? formatDate(opp.close_date) : undefined}
        placeholder="Pick a date…"
        onSave={(v) => updateOpportunity(opp.id, { close_date: v })}
      />
      {pastDue && opp.close_date && (
        <DetailRow label="">
          <p className="flex items-center gap-1.5 py-0.5 text-xs text-amber-700">
            <AlertTriangle size={12} className="flex-shrink-0" />
            {relativeDayLabel(opp.close_date)}. Move the date or update the forecast.
          </p>
        </DetailRow>
      )}
      {(opp.forecast_category === "stale" || opp.forecast_category === "expired") && (
        <EditableField
          label="Reason"
          type="textarea"
          value={opp.forecast_reason}
          placeholder={opp.forecast_category === "stale" ? "Why was it disqualified?" : "Why did the quote expire?"}
          onSave={(v) => updateOpportunity(opp.id, { forecast_reason: v })}
        />
      )}
    </DetailSection>
  );
}
