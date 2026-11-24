"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { CrmModal, btnDanger, btnPrimary, btnSecondary, inputClass } from "@/components/crm/ui";
import { STAGE_KIND_LABELS } from "@/lib/crm/constants";
import type { CrmStage, StageKind } from "@/types/crm";

function StageRow({
  stage,
  index,
  total,
  count,
  onMove,
  onDelete,
}: {
  stage: CrmStage;
  index: number;
  total: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
}) {
  const { updateStage } = useCrm();
  const [name, setName] = useState(stage.name);
  const [probability, setProbability] = useState(String(stage.probability));

  const save = async (patch: Partial<Pick<CrmStage, "name" | "probability" | "kind">>) => {
    try {
      await updateStage(stage.id, patch);
    } catch (err) {
      toast.error((err as Error).message);
      setName(stage.name);
      setProbability(String(stage.probability));
    }
  };

  return (
    <div className="flex items-center gap-2 p-2 border border-gray-200 rounded-lg bg-white">
      <div className="flex flex-col">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          aria-label="Move stage up"
          className="p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-30"
        >
          <ArrowUp size={14} />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(1)}
          aria-label="Move stage down"
          className="p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-30"
        >
          <ArrowDown size={14} />
        </button>
      </div>

      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const trimmed = name.trim();
          if (!trimmed) return setName(stage.name);
          if (trimmed !== stage.name) void save({ name: trimmed });
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="Stage name"
        className={`${inputClass} flex-1 min-w-0`}
      />

      <div className="relative w-20 flex-shrink-0">
        <input
          inputMode="numeric"
          value={probability}
          onChange={(e) => setProbability(e.target.value.replace(/[^0-9]/g, ""))}
          onBlur={() => {
            const n = Math.min(100, Number(probability || 0));
            setProbability(String(n));
            if (n !== stage.probability) void save({ probability: n });
          }}
          aria-label="Win probability"
          className={`${inputClass} pr-6 text-right`}
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">%</span>
      </div>

      <select
        value={stage.kind}
        onChange={(e) => void save({ kind: e.target.value as StageKind })}
        aria-label="Stage type"
        className={`${inputClass} w-32 flex-shrink-0`}
      >
        {(Object.keys(STAGE_KIND_LABELS) as StageKind[]).map((k) => (
          <option key={k} value={k}>
            {STAGE_KIND_LABELS[k]}
          </option>
        ))}
      </select>

      <span className="w-8 text-center text-xs text-gray-400 flex-shrink-0" title="Opportunities in this stage">
        {count}
      </span>

      <button
        type="button"
        onClick={onDelete}
        disabled={total <= 1}
        aria-label="Delete stage"
        title={total <= 1 ? "You need at least one stage" : "Delete stage"}
        className="p-1.5 text-gray-400 hover:text-red-600 disabled:opacity-30 disabled:hover:text-gray-400"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}

export default function ManageStagesModal({ onClose }: { onClose: () => void }) {
  const { stages, opportunities, createStage, deleteStage, reorderStages } = useCrm();
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CrmStage | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [deleting, setDeleting] = useState(false);

  const countFor = (stageId: string) => opportunities.filter((o) => o.stage_id === stageId).length;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    try {
      await createStage({ name: newName, probability: 0, kind: "open" });
      setNewName("");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const ids = stages.map((s) => s.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await reorderStages(ids);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const startDelete = (stage: CrmStage) => {
    setPendingDelete(stage);
    setMoveTo(stages.find((s) => s.id !== stage.id)?.id ?? "");
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteStage(pendingDelete.id, moveTo || null);
      toast.success(`Deleted stage "${pendingDelete.name}"`);
      setPendingDelete(null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const pendingCount = pendingDelete ? countFor(pendingDelete.id) : 0;

  return (
    <CrmModal
      title="Manage fields — pipeline stages"
      onClose={onClose}
      maxWidth="max-w-2xl"
      footer={
        <button type="button" onClick={onClose} className={btnPrimary}>
          Done
        </button>
      }
    >
      <p className="text-sm text-gray-500 mb-4">
        These stages become the columns on your opportunity board. Rename them, set the win probability, mark
        which ones close a deal, reorder them, or add and delete your own.
      </p>

      <div className="flex items-center gap-2 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
        <span className="w-6" />
        <span className="flex-1">Stage</span>
        <span className="w-20 text-right">Win %</span>
        <span className="w-32">Type</span>
        <span className="w-8 text-center">Opps</span>
        <span className="w-8" />
      </div>

      <div className="space-y-2">
        {stages.map((stage, index) => (
          <StageRow
            key={stage.id}
            stage={stage}
            index={index}
            total={stages.length}
            count={countFor(stage.id)}
            onMove={(direction) => void handleMove(index, direction)}
            onDelete={() => startDelete(stage)}
          />
        ))}
      </div>

      {pendingDelete && (
        <div className="mt-4 p-3 border border-red-200 bg-red-50 rounded-lg">
          <p className="text-sm text-gray-800">
            Delete <strong>{pendingDelete.name}</strong>?
            {pendingCount > 0
              ? ` ${pendingCount} opportunit${pendingCount === 1 ? "y is" : "ies are"} in this stage — choose where to move ${pendingCount === 1 ? "it" : "them"}.`
              : " No opportunities are in this stage."}
          </p>
          {pendingCount > 0 && (
            <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className={`${inputClass} mt-2`}>
              {stages
                .filter((s) => s.id !== pendingDelete.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    Move to {s.name}
                  </option>
                ))}
            </select>
          )}
          <div className="flex gap-2 mt-3">
            <button type="button" onClick={() => setPendingDelete(null)} className={btnSecondary}>
              Keep stage
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              disabled={deleting || (pendingCount > 0 && !moveTo)}
              className={btnDanger}
            >
              {deleting ? "Deleting…" : "Delete stage"}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleAdd} className="mt-4 flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New stage name, e.g. Contract Sent"
          className={`${inputClass} flex-1`}
        />
        <button type="submit" disabled={adding || !newName.trim()} className={btnPrimary}>
          <Plus size={15} />
          Add stage
        </button>
      </form>
    </CrmModal>
  );
}
