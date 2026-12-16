"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import {
  Mail,
  Phone,
  StickyNote,
  Plus,
  Pencil,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import toast from "react-hot-toast";
import { useCrm, type ActivityFilter } from "@/components/crm/CrmProvider";
import { TaskPanel } from "@/components/crm/tasks";
import {
  Avatar,
  CrmModal,
  Field,
  btnSecondary,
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
import type { ActivityKind, CrmActivity, CrmCustomField } from "@/types/crm";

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

const fieldTypes = {
  text: "Text", tel: "Phone", email: "Email", date: "Date", number: "Number", url: "Website",
};

export function DetailSection({ entity, title, section, record, onSaveFields, children }: {
  entity: "contact" | "account" | "opportunity";
  title: string;
  section: string;
  record: { id: string; custom_fields?: CrmCustomField[] };
  onSaveFields: (fields: CrmCustomField[]) => Promise<void>;
  children: React.ReactNode;
}) {
  const { userId, organizationId } = useCrm();
  const plural = entity === "opportunity" ? "opportunities" : entity + "s";
  const [db] = useState(() => createClient());
  const preview = record.custom_fields === undefined && process.env.NODE_ENV === "development";
  const fieldsAvailable = preview || record.custom_fields !== undefined;
  const storageKey = `crm-preview:${userId}:${record.id}:${section}`;
  const [local, setLocal] = useState<CrmCustomField[]>([]);
  useEffect(() => {
    if (preview) setLocal(JSON.parse(sessionStorage.getItem(storageKey) ?? "[]"));
  }, [preview, storageKey]);
  const fields = preview ? local : record.custom_fields ?? [];
  const sharedKey = `crm-shared:${organizationId}:${userId}:${entity}:${section}`;
  const [definitions, setDefinitions] = useState<CrmCustomField[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!organizationId || !fieldsAvailable) return;
    let active = true;
    setReady(false);
    setLoadFailed(false);
    if (preview) {
      setDefinitions(JSON.parse(sessionStorage.getItem(sharedKey) ?? "[]"));
      setReady(true);
      return;
    }
    void db.from("crm_shared_fields").select("id,section,label,type")
      .eq("organization_id", organizationId).eq("entity", entity).eq("section", section)
      .order("created_at").then(({ data, error }) => {
        if (!active) return;
        if (error) setLoadFailed(true);
        else setDefinitions(data.map((row) => ({ ...row, shared: true, value: "" })));
        setReady(true);
      });
    return () => { active = false; };
  }, [db, organizationId, entity, section, preview, sharedKey, fieldsAvailable]);

  const current = [
    ...fields.filter((f) => f.section === section && !f.shared),
    ...definitions.map((d) => ({ ...d, value: fields.find((f) => f.id === d.id)?.value ?? "" })),
  ];

  async function writeRecord(next: CrmCustomField[]) {
    if (preview) {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
      setLocal(next);
    } else {
      await onSaveFields(next);
    }
  }

  async function writeDefinition(field: CrmCustomField, remove: boolean) {
    const { id, label, type } = field;
    const definition = { ...field, id: id || crypto.randomUUID(), value: "" };
    const next = remove ? definitions.filter((f) => f.id !== id)
      : id ? definitions.map((f) => f.id === id ? definition : f)
      : [...definitions, definition];
    if (preview) {
      sessionStorage.setItem(sharedKey, JSON.stringify(next));
    } else {
      const table = db.from("crm_shared_fields");
      const query = !id
        ? table.insert({ id: definition.id, organization_id: organizationId, entity, section, label, type })
        : (remove ? table.delete() : table.update({ label, type })).eq("id", id);
      const { error } = await query.select("id").single();
      if (error) throw new Error(error.code === "23505" ? "Choose a different field name." : error.message);
    }
    setDefinitions(next);
  }

  const [draft, setDraft] = useState<CrmCustomField | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const close = () => {
    if (!saving) {
      setDraft(null);
      setRemoving(false);
    }
  };

  async function save(remove = false) {
    if (!draft || saving) return;
    const field = { ...draft, label: draft.label.trim(), value: draft.value.trim() };
    if (!remove && !field.label) return;
    if (!remove && current.some((f) => f.id !== field.id && f.label.toLowerCase() === field.label.toLowerCase())) {
      toast.error("Choose a different field name.");
      return;
    }
    const next = remove ? fields.filter((f) => f.id !== field.id)
      : field.id ? fields.map((f) => f.id === field.id ? field : f)
      : [...fields, { ...field, id: crypto.randomUUID() }];
    setSaving(true);
    try {
      if (field.shared) await writeDefinition(field, remove);
      else await writeRecord(next);
      setDraft(null);
      setRemoving(false);
    } catch (error) {
      toast.error((error as Error).message || "Could not save field.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="py-2.5 border-t border-gray-100 first:border-t-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <h3 className={text.eyebrow}>{title}</h3>
        {fieldsAvailable && <button type="button" disabled={!ready || loadFailed} aria-label={`Add field to ${title}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-green-800 hover:underline py-1"
          onClick={() => setDraft({ id: "", section, label: "", type: "text", value: "" })}>
          <Plus size={13} /> Add field
        </button>}
      </div>
      <div>{children}</div>
      {loadFailed && <p className="text-xs text-red-700">Shared fields could not be loaded.</p>}
      {current.map((field) => (
        <div key={field.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
          <EditableField label={field.label} type={field.type} value={field.value}
            onSave={(value) => {
              const updated = { ...field, value: value ?? "" };
              return writeRecord(fields.some((f) => f.id === field.id)
                ? fields.map((f) => f.id === field.id ? updated : f)
                : [...fields, updated]);
            }} />
          <button type="button" onClick={() => setDraft(field)} aria-label={`Edit ${field.label} settings`}
            title={field.shared ? `Shared across all ${plural}` : `This ${entity} only`}
            className="p-1 text-gray-400 hover:text-gray-800">
            <Pencil size={13} />
          </button>
        </div>
      ))}
      {draft && (
        <CrmModal title={removing ? "Remove field?" : draft.id ? "Edit field" : "Add field"} onClose={close}>
          {removing ? (
            <div className="space-y-4 text-sm">
              <p>Remove “{draft.label}” from {draft.shared ? `all ${plural} in your organization` : `this ${entity}`}?</p>
              <div className="flex justify-end gap-2">
                <button type="button" className={btnSecondary} disabled={saving} onClick={() => setRemoving(false)}>Cancel</button>
                <button type="button" className="text-sm text-red-700 px-3" disabled={saving} onClick={() => void save(true)}>Remove field</button>
              </div>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
              <p className="text-xs text-gray-500">{title}</p>
              {preview && <p className="text-xs text-amber-800">Preview only. Custom fields are saved in this tab until it closes.</p>}
              <Field label="Field name">
                <input autoFocus required maxLength={60} className={inputClass} placeholder="e.g. Second phone"
                  value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
              </Field>
              <Field label="Field type">
                <select className={inputClass} value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value as CrmCustomField["type"] })}>
                  {Object.entries(fieldTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </Field>
              {draft.id ? (
                <p className="text-xs text-gray-600">
                  {draft.shared ? `Changes apply to all ${plural}.` : `This ${entity} only.`}
                </p>
              ) : (
                <fieldset className="space-y-2 text-[13px] text-gray-800">
                  <legend className="font-medium">Show field on</legend>
                  {[false, true].map((shared) => (
                    <label key={String(shared)} className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="fieldScope" className="accent-green-800"
                        checked={Boolean(draft.shared) === shared}
                        onChange={() => setDraft({ ...draft, shared })} />
                      {shared ? `All ${plural}` : `This ${entity} only`}
                    </label>
                  ))}
                  <p className="text-xs text-gray-500">
                    {draft.shared ? `Each ${entity} has its own value, including new ${plural}.` : "Enter the value on the card after adding the field."}
                  </p>
                </fieldset>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                {draft.id && <button type="button" disabled={saving} onClick={() => setRemoving(true)} className="mr-auto text-xs text-red-700">Remove field</button>}
                <button type="button" className={btnSecondary} disabled={saving} onClick={close}>Cancel</button>
                <button type="submit" className={btnPrimary} disabled={saving || !draft.label.trim()}>
                  {saving ? "Saving…" : draft.id ? "Save changes" : "Add field"}
                </button>
              </div>
            </form>
          )}
        </CrmModal>
      )}
    </div>
  );
}


export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] items-start gap-2">
      <span className={`${text.label} pt-[6px] break-words`} title={label}>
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

type PanelTab = "activity" | "tasks" | "quotes" | "proposals";

const KIND_META: Record<ActivityKind, { label: string; icon: LucideIcon; placeholder: string }> = {
  note: { label: "Note", icon: StickyNote, placeholder: "Jot down a note…" },
  call: { label: "Call", icon: Phone, placeholder: "What did you discuss?" },
  email: { label: "Email", icon: Mail, placeholder: "Summarize the email…" },
};

export function ActivityPanel({
  filter,
  context,
  quotes,
  proposals,
}: {
  filter: ActivityFilter;
  context: { accountId?: string | null; contactId?: string | null; opportunityId?: string | null };
  quotes?: React.ReactNode;
  proposals?: React.ReactNode;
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
    { id: "activity", label: "Notes" },
    { id: "tasks", label: "Tasks" },
  ];
  if (quotes) tabs.push({ id: "quotes", label: "Quotes" });
  if (proposals) tabs.push({ id: "proposals", label: "Proposals" });

  return (
    <section className={`${surface.card} min-w-0`}>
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

      {tab === "tasks" && <TaskPanel filter={filter} />}
      {tab === "quotes" && quotes}
      {tab === "proposals" && proposals}
    </section>
  );
}
