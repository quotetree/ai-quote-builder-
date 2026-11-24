"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  CheckSquare,
  FileText,
  Mail,
  Pencil,
  Phone,
  StickyNote,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { useCrm, type ActivityFilter } from "@/components/crm/CrmProvider";
import { btnPrimary, inputClass } from "@/components/crm/ui";
import { formatDateTime } from "@/lib/crm/constants";
import type { ActivityKind, CrmActivity } from "@/types/crm";

// ── Layout helpers ───────────────────────────────────────────────────────────

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-3">
      <ArrowLeft size={14} />
      {label}
    </Link>
  );
}

export function DetailCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white border border-gray-200 rounded-xl">
      <header className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {action}
      </header>
      <div className="px-4 py-2">{children}</div>
    </section>
  );
}

export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-1.5">
      <span className="w-32 flex-shrink-0 pt-1.5 text-xs font-medium text-gray-500">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

export function NotFound({ what, backHref }: { what: string; backHref: string }) {
  return (
    <div className="max-w-md mx-auto mt-20 text-center">
      <h1 className="text-lg font-semibold text-gray-900">{what} not found</h1>
      <p className="text-sm text-gray-500 mt-1">It may have been deleted, or it belongs to a different organization.</p>
      <Link href={backHref} className={`${btnPrimary} mt-4`}>
        Back to CRM
      </Link>
    </div>
  );
}

// ── Inline-editable field ────────────────────────────────────────────────────

export function EditableField({
  label,
  value,
  onSave,
  type = "text",
  options,
  display,
  placeholder = "Add…",
  required,
}: {
  label: string;
  value: string | null;
  onSave: (value: string | null) => Promise<void>;
  type?: "text" | "textarea" | "date" | "number" | "email" | "tel" | "url";
  /** Renders a select instead of free text. */
  options?: { value: string; label: string }[];
  /** Read-only rendering of the value (e.g. formatted currency). */
  display?: string;
  placeholder?: string;
  required?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");

  useEffect(() => {
    if (!editing) setDraft(value ?? "");
  }, [value, editing]);

  const save = async (next: string) => {
    const trimmed = next.trim();
    if (trimmed === (value ?? "")) return;
    if (required && !trimmed) {
      toast.error(`${label} can't be empty`);
      setDraft(value ?? "");
      return;
    }
    try {
      await onSave(trimmed === "" ? null : trimmed);
    } catch (err) {
      toast.error((err as Error).message);
      setDraft(value ?? "");
    }
  };

  if (options) {
    return (
      <DetailRow label={label}>
        <select
          value={value ?? ""}
          onChange={(e) => void save(e.target.value)}
          className="w-full px-2 py-1.5 -ml-2 text-sm text-gray-900 bg-transparent rounded-md border border-transparent hover:border-gray-300 focus:border-green-600 focus:outline-none focus:bg-white"
        >
          <option value="">—</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </DetailRow>
    );
  }

  if (editing) {
    const commit = () => {
      setEditing(false);
      void save(draft);
    };
    return (
      <DetailRow label={label}>
        {type === "textarea" ? (
          <textarea
            autoFocus
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(value ?? "");
                setEditing(false);
              }
            }}
            className={inputClass}
          />
        ) : (
          <input
            autoFocus
            type={type}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") {
                setDraft(value ?? "");
                setEditing(false);
              }
            }}
            className={inputClass}
          />
        )}
      </DetailRow>
    );
  }

  const shown = display ?? value;
  return (
    <DetailRow label={label}>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="group w-full flex items-start justify-between gap-2 text-left px-2 py-1.5 -ml-2 rounded-md hover:bg-gray-100"
      >
        <span className={`text-sm whitespace-pre-wrap break-words ${shown ? "text-gray-900" : "text-gray-400"}`}>
          {shown || placeholder}
        </span>
        <Pencil size={12} className="mt-1 flex-shrink-0 text-gray-300 opacity-0 group-hover:opacity-100" />
      </button>
    </DetailRow>
  );
}

// ── Tabs: log work + activity feed ───────────────────────────────────────────

type PanelTab = "activity" | "tasks" | "events" | "documents";

const KIND_META: Record<ActivityKind, { label: string; icon: typeof Phone; placeholder: string }> = {
  note: { label: "Note", icon: StickyNote, placeholder: "Jot down a note…" },
  call: { label: "Call", icon: Phone, placeholder: "What did you discuss?" },
  email: { label: "Email", icon: Mail, placeholder: "Summarize the email…" },
};

function ComingSoon({ icon: Icon, title }: { icon: typeof Phone; title: string }) {
  return (
    <div className="flex flex-col items-center text-center py-14 px-6">
      <span className="p-3 bg-gray-100 rounded-full text-gray-400 mb-3">
        <Icon size={20} />
      </span>
      <p className="text-sm font-medium text-gray-700">{title}</p>
      <p className="text-xs text-gray-400 mt-1">Coming in the next phase of the CRM.</p>
    </div>
  );
}

export function ActivityPanel({
  filter,
  context,
  documents,
}: {
  filter: ActivityFilter;
  context: { accountId?: string | null; contactId?: string | null; opportunityId?: string | null };
  /** Content for the Documents tab; the tab is hidden when omitted. */
  documents?: React.ReactNode;
}) {
  const { loadActivities, logActivity, deleteActivity, ownerName } = useCrm();
  const [tab, setTab] = useState<PanelTab>("activity");
  const [kind, setKind] = useState<ActivityKind>("note");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<CrmActivity[] | null>(null);

  const { accountId, contactId, opportunityId } = filter;
  const reload = useCallback(async () => {
    try {
      setItems(await loadActivities({ accountId, contactId, opportunityId }));
    } catch (err) {
      toast.error((err as Error).message);
      setItems([]);
    }
  }, [loadActivities, accountId, contactId, opportunityId]);

  useEffect(() => {
    setItems(null);
    void reload();
  }, [reload]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() && !body.trim()) {
      toast.error("Add a subject or some details first");
      return;
    }
    setSaving(true);
    try {
      const created = await logActivity({ kind, subject, body, ...context });
      setItems((prev) => [created, ...(prev ?? [])]);
      setSubject("");
      setBody("");
      toast.success(`${KIND_META[kind].label} logged`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this activity?")) return;
    try {
      await deleteActivity(id);
      setItems((prev) => (prev ?? []).filter((a) => a.id !== id));
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const tabs: { id: PanelTab; label: string }[] = [
    { id: "activity", label: "Activity" },
    { id: "tasks", label: "Tasks" },
    { id: "events", label: "Events" },
    ...(documents ? [{ id: "documents" as PanelTab, label: "Documents" }] : []),
  ];

  return (
    <section className="bg-white border border-gray-200 rounded-xl">
      <div className="flex border-b border-gray-200 px-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.id ? "border-green-600 text-green-800" : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "activity" && (
        <div className="p-4">
          <form onSubmit={submit} className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
            <div className="flex items-center gap-1.5 mb-2.5">
              {(Object.keys(KIND_META) as ActivityKind[]).map((k) => {
                const Icon = KIND_META[k].icon;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      kind === k
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-white text-gray-600 border-gray-300 hover:bg-gray-100"
                    }`}
                  >
                    <Icon size={13} />
                    Log {KIND_META[k].label.toLowerCase()}
                  </button>
                );
              })}
              <span className="ml-auto text-[11px] text-gray-400">Tasks &amp; events coming soon</span>
            </div>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className={`${inputClass} mb-2`}
            />
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              placeholder={KIND_META[kind].placeholder}
              className={inputClass}
            />
            <div className="flex justify-end mt-2">
              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving ? "Logging…" : `Log ${KIND_META[kind].label.toLowerCase()}`}
              </button>
            </div>
          </form>

          <div className="mt-5">
            {items === null && <p className="text-sm text-gray-400 py-4">Loading activity…</p>}
            {items?.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-6">
                No activity yet. Log a call, email or note above to start the timeline.
              </p>
            )}
            <ol className="space-y-4">
              {items?.map((a) => {
                const meta = KIND_META[a.kind] ?? KIND_META.note;
                const Icon = meta.icon;
                return (
                  <li key={a.id} className="group flex gap-3">
                    <span className="w-8 h-8 flex-shrink-0 rounded-full bg-green-50 text-green-700 flex items-center justify-center">
                      <Icon size={15} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-gray-900 break-words">
                          {a.subject || `${meta.label} logged`}
                        </p>
                        <button
                          type="button"
                          onClick={() => void remove(a.id)}
                          aria-label="Delete activity"
                          className="p-1 text-gray-300 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {a.body && <p className="text-sm text-gray-600 whitespace-pre-wrap break-words mt-0.5">{a.body}</p>}
                      <p className="text-xs text-gray-400 mt-1">
                        {meta.label} · {ownerName(a.created_by)} · {formatDateTime(a.created_at)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {tab === "tasks" && <ComingSoon icon={CheckSquare} title="Tasks and assignments" />}
      {tab === "events" && <ComingSoon icon={CalendarDays} title="Events and meetings" />}
      {tab === "documents" && (documents ?? <ComingSoon icon={FileText} title="Documents" />)}
    </section>
  );
}
