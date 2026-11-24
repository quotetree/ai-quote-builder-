"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  CheckSquare,
  FileText,
  Mail,
  Phone,
  StickyNote,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import toast from "react-hot-toast";
import { useCrm, type ActivityFilter } from "@/components/crm/CrmProvider";
import {
  Avatar,
  EmptyState,
  TabBar,
  btnGhost,
  btnIcon,
  btnPrimary,
  inlineControlClass,
  inlineSelectClass,
  inputClass,
  surface,
  text,
} from "@/components/crm/ui";
import { formatDateTime } from "@/lib/crm/constants";
import type { ActivityKind, CrmActivity } from "@/types/crm";

// ── Cards & rows ─────────────────────────────────────────────────────────────

export function DetailCard({
  title,
  action,
  children,
  flush,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Removes body padding so rows can run edge to edge (related lists). */
  flush?: boolean;
}) {
  return (
    <section className={surface.card}>
      <header className="flex items-center justify-between h-10 px-4 border-b border-gray-200">
        <h2 className={text.sectionTitle}>{title}</h2>
        {action}
      </header>
      <div className={flush ? "" : "px-4 py-1"}>{children}</div>
    </section>
  );
}

/** A labelled group of fields inside a DetailCard. */
export function DetailSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5 border-t border-gray-100 first:border-t-0">
      {title && <h3 className={`${text.eyebrow} mb-1`}>{title}</h3>}
      <div>{children}</div>
    </div>
  );
}

export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] items-start gap-2">
      <span className={`${text.label} pt-[6px] truncate`} title={label}>
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Read-only value aligned with editable ones. */
export function StaticValue({ children }: { children: React.ReactNode }) {
  return <p className="py-[5px] text-[13px] leading-5 text-gray-500 border border-transparent">{children}</p>;
}

export function RelatedCard({
  title,
  count,
  onAdd,
  addLabel = "Add",
  empty,
  children,
}: {
  title: string;
  count: number;
  onAdd?: () => void;
  addLabel?: string;
  empty: { title: string; description?: string };
  children: React.ReactNode;
}) {
  return (
    <DetailCard
      title={`${title} · ${count}`}
      flush
      action={
        onAdd && (
          <button type="button" onClick={onAdd} className={`${btnGhost} !h-7 !px-2 !text-xs`}>
            + {addLabel}
          </button>
        )
      }
    >
      {count === 0 ? (
        <EmptyState title={empty.title} description={empty.description} />
      ) : (
        <ul className="divide-y divide-gray-100">{children}</ul>
      )}
    </DetailCard>
  );
}

export function RelatedRow({
  href,
  title,
  subtitle,
  trailing,
}: {
  href: string;
  title: string;
  subtitle?: string | null;
  trailing?: React.ReactNode;
}) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-3 px-4 py-2 hover:bg-gray-50 transition-colors">
        <span className="min-w-0">
          <span className="block text-[13px] font-medium text-gray-900 truncate">{title}</span>
          {subtitle && <span className="block text-xs text-gray-500 truncate">{subtitle}</span>}
        </span>
        {trailing && <span className="flex items-center gap-3 flex-shrink-0 text-[13px] text-gray-600">{trailing}</span>}
      </Link>
    </li>
  );
}

export function NotFound({ what, backHref }: { what: string; backHref: string }) {
  return (
    <div className="max-w-sm mx-auto mt-24 text-center">
      <h1 className="text-[15px] font-medium text-gray-900">{what} not found</h1>
      <p className={`${text.secondary} mt-1`}>It may have been deleted, or it belongs to a different organization.</p>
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
        <select value={value ?? ""} onChange={(e) => void save(e.target.value)} className={inlineSelectClass}>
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
    const cancel = () => {
      setDraft(value ?? "");
      setEditing(false);
    };
    return (
      <DetailRow label={label}>
        {type === "textarea" ? (
          <textarea
            autoFocus
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Escape" && cancel()}
            className={`${inlineControlClass} !bg-white`}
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
              if (e.key === "Escape") cancel();
            }}
            className={`${inlineControlClass} !bg-white`}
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
        title="Click to edit"
        className="block w-[calc(100%+0.5rem)] -ml-2 px-2 py-[5px] text-left border border-transparent rounded-md hover:border-gray-200 hover:bg-gray-50 transition-colors cursor-text"
      >
        <span
          className={`block text-[13px] leading-5 whitespace-pre-wrap break-words ${
            shown ? "text-gray-900" : "text-gray-400"
          }`}
        >
          {shown || placeholder}
        </span>
      </button>
    </DetailRow>
  );
}

// ── Tabs: log work + activity feed ───────────────────────────────────────────

type PanelTab = "activity" | "tasks" | "events" | "documents";

const KIND_META: Record<ActivityKind, { label: string; icon: LucideIcon; placeholder: string }> = {
  note: { label: "Note", icon: StickyNote, placeholder: "Jot down a note…" },
  call: { label: "Call", icon: Phone, placeholder: "What did you discuss?" },
  email: { label: "Email", icon: Mail, placeholder: "Summarize the email…" },
};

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
    <section className={surface.card}>
      <TabBar tabs={tabs} active={tab} onChange={setTab} />

      {tab === "activity" && (
        <div className="p-4">
          <form onSubmit={submit} className="border border-gray-200 rounded-md bg-gray-50/60 p-3">
            <div className="flex items-center gap-1 mb-2">
              {(Object.keys(KIND_META) as ActivityKind[]).map((k) => {
                const Icon = KIND_META[k].icon;
                const active = kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`inline-flex items-center gap-1.5 h-7 px-2 text-xs font-medium rounded transition-colors ${
                      active ? "bg-white text-gray-900 border border-gray-200" : "text-gray-500 hover:text-gray-800 border border-transparent"
                    }`}
                  >
                    <Icon size={12} />
                    {KIND_META[k].label}
                  </button>
                );
              })}
              <span className={`ml-auto ${text.meta}`}>Tasks &amp; events coming soon</span>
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
              rows={2}
              placeholder={KIND_META[kind].placeholder}
              className={inputClass}
            />
            <div className="flex justify-end mt-2">
              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving ? "Logging…" : `Log ${KIND_META[kind].label.toLowerCase()}`}
              </button>
            </div>
          </form>

          <div className="mt-4">
            {items === null && <p className={`${text.secondary} py-3`}>Loading activity…</p>}
            {items?.length === 0 && (
              <EmptyState
                icon={StickyNote}
                title="No activity yet"
                description="Log a call, email or note above to start the timeline."
              />
            )}
            <ol className="divide-y divide-gray-100">
              {items?.map((a) => {
                const meta = KIND_META[a.kind] ?? KIND_META.note;
                const Icon = meta.icon;
                const author = ownerName(a.created_by);
                return (
                  <li key={a.id} className="group flex gap-3 py-3 first:pt-0">
                    <span className="mt-0.5 w-6 h-6 flex-shrink-0 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center">
                      <Icon size={12} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-medium text-gray-900 break-words">
                          {a.subject || `${meta.label} logged`}
                        </p>
                        <button
                          type="button"
                          onClick={() => void remove(a.id)}
                          aria-label="Delete activity"
                          className={`${btnIcon} !h-6 !w-6 -mt-0.5 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:!text-red-600`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {a.body && (
                        <p className="text-[13px] leading-5 text-gray-600 whitespace-pre-wrap break-words mt-0.5">{a.body}</p>
                      )}
                      <p className={`${text.meta} mt-1 flex items-center gap-1.5`}>
                        <Avatar name={author} size={14} />
                        {author} · {meta.label} · {formatDateTime(a.created_at)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <EmptyState icon={CheckSquare} title="Tasks and assignments" description="Coming in the next phase of the CRM." />
      )}
      {tab === "events" && (
        <EmptyState icon={CalendarDays} title="Events and meetings" description="Coming in the next phase of the CRM." />
      )}
      {tab === "documents" && (documents ?? <EmptyState icon={FileText} title="Documents" />)}
    </section>
  );
}
