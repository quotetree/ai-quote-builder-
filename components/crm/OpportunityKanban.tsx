"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { Avatar, btnIcon } from "@/components/crm/ui";
import { ForecastPill } from "@/components/crm/ForecastBits";
import { formatDate, formatMoneyCompact } from "@/lib/crm/constants";
import { isPastDue } from "@/lib/crm/forecast";
import type { CrmOpportunity, StageKind } from "@/types/crm";

const DOT: Record<StageKind, string> = {
  open: "bg-gray-400",
  won: "bg-brand-green",
  lost: "bg-red-400",
};

export default function OpportunityKanban({
  opportunities,
  onAdd,
}: {
  opportunities: CrmOpportunity[];
  onAdd: (stageId: string) => void;
}) {
  const { stages, accountById, ownerName, moveOpportunity } = useCrm();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [overCard, setOverCard] = useState<string | null>(null);

  const columns = useMemo(
    () =>
      stages.map((stage) => {
        const items = opportunities
          .filter((o) => o.stage_id === stage.id)
          .sort((a, b) => a.position - b.position);
        return { stage, items, total: items.reduce((sum, o) => sum + o.amount, 0) };
      }),
    [stages, opportunities]
  );

  const drop = async (stageId: string, beforeId: string | null) => {
    const id = draggingId;
    setDraggingId(null);
    setOverStage(null);
    setOverCard(null);
    if (!id || id === beforeId) return;
    try {
      await moveOpportunity(id, stageId, beforeId);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-3 items-start">
      {columns.map(({ stage, items, total }) => {
        const isOver = overStage === stage.id && draggingId !== null;
        return (
          <section
            key={stage.id}
            aria-label={stage.name}
            onDragOver={(e) => {
              if (!draggingId) return;
              e.preventDefault();
              setOverStage(stage.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setOverStage((s) => (s === stage.id ? null : s));
                setOverCard(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              void drop(stage.id, null);
            }}
            className={`w-[264px] flex-shrink-0 rounded-lg border transition-colors ${
              isOver ? "bg-green-50/60 border-green-300" : "bg-gray-50 border-gray-200"
            }`}
          >
            <header className="flex items-center gap-2 h-10 pl-3 pr-1.5">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${DOT[stage.kind]}`} />
              <h3 className="text-[13px] font-medium text-gray-900 truncate">{stage.name}</h3>
              <span className="text-xs text-gray-400 tabular-nums">{items.length}</span>
              <span className="ml-auto text-xs text-gray-500 tabular-nums">{formatMoneyCompact(total)}</span>
              <button
                type="button"
                onClick={() => onAdd(stage.id)}
                aria-label={`Add project to ${stage.name}`}
                className={`${btnIcon} !h-6 !w-6`}
              >
                <Plus size={14} />
              </button>
            </header>

            <div className="px-2 pb-2 space-y-1.5 min-h-[48px]">
              {items.map((o) => {
                const owner = ownerName(o.owner_id);
                return (
                  <article
                    key={o.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", o.id);
                      setDraggingId(o.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setOverStage(null);
                      setOverCard(null);
                    }}
                    onDragOver={(e) => {
                      if (!draggingId || draggingId === o.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setOverStage(stage.id);
                      setOverCard(o.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void drop(stage.id, o.id);
                    }}
                    className={`bg-white rounded-md border px-3 py-2.5 cursor-grab active:cursor-grabbing transition-colors hover:border-gray-300 ${
                      draggingId === o.id ? "opacity-40" : ""
                    } ${overCard === o.id ? "border-green-600" : "border-gray-200"}`}
                  >
                    <Link
                      href={`/crm/projects/${o.id}`}
                      draggable={false}
                      className="block text-[13px] font-medium leading-snug text-gray-900 hover:underline line-clamp-2"
                    >
                      {o.name}
                    </Link>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">{accountById(o.account_id)?.name ?? "NA"}</p>
                    <div className="mt-1.5">
                      <ForecastPill category={o.forecast_category} />
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[13px] font-medium text-gray-900 tabular-nums">{formatMoneyCompact(o.amount)}</span>
                      <span className="flex items-center gap-2 text-[11px] text-gray-400">
                        {o.close_date && (
                          <span className={isPastDue(o) ? "text-red-600 font-medium" : undefined} title={isPastDue(o) ? "Past the forecast date" : undefined}>
                            {formatDate(o.close_date)}
                          </span>
                        )}
                        <Avatar name={owner} size={18} />
                      </span>
                    </div>
                  </article>
                );
              })}
              {items.length === 0 && <p className="text-xs text-gray-400 text-center py-3">No projects</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
