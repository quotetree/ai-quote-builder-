"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { formatDate, formatMoneyCompact, initials } from "@/lib/crm/constants";
import type { CrmOpportunity } from "@/types/crm";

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
    <div className="flex gap-3 overflow-x-auto pb-4 items-start">
      {columns.map(({ stage, items, total }) => {
        const isOver = overStage === stage.id && draggingId !== null;
        const accent =
          stage.kind === "won" ? "border-t-green-600" : stage.kind === "lost" ? "border-t-red-400" : "border-t-gray-400";
        return (
          <section
            key={stage.id}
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
            className={`w-72 flex-shrink-0 rounded-xl border border-gray-200 border-t-4 ${accent} bg-gray-50 transition-colors ${
              isOver ? "bg-green-50 border-green-300" : ""
            }`}
          >
            <header className="px-3 pt-3 pb-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900 truncate">{stage.name}</h3>
                <button
                  type="button"
                  onClick={() => onAdd(stage.id)}
                  aria-label={`Add opportunity to ${stage.name}`}
                  className="p-1 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-200"
                >
                  <Plus size={15} />
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {items.length} opportunit{items.length === 1 ? "y" : "ies"} · {formatMoneyCompact(total)}
              </p>
            </header>

            <div className="px-2 pb-2 space-y-2 min-h-[56px]">
              {items.map((o) => (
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
                  className={`bg-white rounded-lg border p-3 shadow-sm cursor-grab active:cursor-grabbing transition-shadow hover:shadow-md ${
                    draggingId === o.id ? "opacity-40" : ""
                  } ${overCard === o.id ? "border-green-500 border-t-2" : "border-gray-200"}`}
                >
                  <Link
                    href={`/crm/opportunities/${o.id}`}
                    draggable={false}
                    className="block text-sm font-medium text-gray-900 hover:underline line-clamp-2"
                  >
                    {o.name}
                  </Link>
                  <p className="text-xs text-gray-500 mt-0.5 truncate">{accountById(o.account_id)?.name ?? "No account"}</p>
                  <div className="flex items-center justify-between mt-2.5">
                    <span className="text-sm font-semibold text-gray-900">{formatMoneyCompact(o.amount)}</span>
                    <span
                      title={ownerName(o.owner_id)}
                      className="w-6 h-6 rounded-full bg-green-100 text-green-800 text-[10px] font-semibold flex items-center justify-center"
                    >
                      {initials(ownerName(o.owner_id))}
                    </span>
                  </div>
                  {o.close_date && (
                    <p className="flex items-center gap-1 text-xs text-gray-400 mt-1.5">
                      <Calendar size={11} />
                      {formatDate(o.close_date)}
                    </p>
                  )}
                </article>
              ))}
              {items.length === 0 && (
                <p className="text-xs text-gray-400 text-center py-3">Drop an opportunity here</p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
