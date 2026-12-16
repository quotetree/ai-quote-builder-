"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { CrmModal, btnDanger, btnPrimary, btnSecondary, inputClass } from "@/components/crm/ui";
import type { CrmStage } from "@/types/crm";

function StageRow({
  stage,
  index,
  total,
  onMove,
  onDelete,
}: {
  stage: CrmStage;
  index: number;
  total: number;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
}) {
  const { updateStage } = useCrm();
  const [name, setName] = useState(stage.name);

  const save = async (name: string) => {
    try {
      await updateStage(stage.id, { name });
    } catch (err) {
      toast.error((err as Error).message);
      setName(stage.name);
    }
  };

  return (
    <div className="flex items-center gap-2 px-1.5 py-1.5 border border-gray-200 rounded-md bg-white">
      <div className="flex flex-col">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          aria-label="Move stage up"
          className="p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-30"
        >
          <ArrowUp size={13} />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(1)}
          aria-label="Move stage down"
          className="p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-30"
        >
          <ArrowDown size={13} />
        </button>
      </div>

      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const trimmed = name.trim();
          if (!trimmed) return setName(stage.name);
          setName(trimmed);
          if (trimmed !== stage.name) void save(trimmed);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="Stage name"
        className={`${inputClass} flex-1 min-w-0`}
      />

      <button
        type="button"
        onClick={onDelete}
        disabled={total <= 1}
        aria-label="Delete stage"
        title={total <= 1 ? "You need at least one stage" : "Delete stage"}
        className="p-1.5 text-gray-400 hover:text-red-600 disabled:opacity-30 disabled:hover:text-gray-400"
      >
        <Trash2 size={14} />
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
      await createStage({ name: newName.trim(), probability: 0, kind: "open" });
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
      title="Manage Stages"
      onClose={onClose}
      maxWidth="max-w-lg"
      footer={
        <button type="button" onClick={onClose} className={btnPrimary}>
          Done
        </button>
      }
    >
      <p className="text-[13px] text-gray-500 mb-3">
        Each stage is a column on your Kanban board. Edit a name or add a new stage below.
      </p>

      <div className="space-y-2">
        {stages.map((stage, index) => (
          <StageRow
            key={stage.id}
            stage={stage}
            index={index}
            total={stages.length}
            onMove={(direction) => void handleMove(index, direction)}
            onDelete={() => startDelete(stage)}
          />
        ))}
      </div>

      {pendingDelete && (
        <div className="mt-3 p-3 border border-red-200 bg-red-50 rounded-md">
          <p className="text-[13px] text-gray-800">
            Delete <strong>{pendingDelete.name}</strong>?
            {pendingCount > 0
              ? ` ${pendingCount} project${pendingCount === 1 ? " is" : "s are"} in this stage — choose where to move ${pendingCount === 1 ? "it" : "them"}.`
              : " No projects are in this stage."}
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

      <form onSubmit={handleAdd} className="mt-3 flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          aria-label="New stage name"
          placeholder="New stage name"
          className={`${inputClass} flex-1`}
        />
        <button type="submit" disabled={adding || !newName.trim()} className={btnPrimary}>
          <Plus size={14} />
          Add stage
        </button>
      </form>
    </CrmModal>
  );
}
