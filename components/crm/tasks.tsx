"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, CheckSquare, Flag, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import {
  Avatar,
  CrmModal,
  EmptyState,
  Field,
  MigrationNotice,
  OwnerSelect,
  Pill,
  SearchSelect,
  Segmented,
  TabBar,
  btnDanger,
  btnPrimary,
  btnSecondary,
  inputClass,
  selectClass,
  surface,
} from "@/components/crm/ui";
import {
  TASK_BUCKET_LABELS,
  compareTasks,
  dueLabel,
  taskBucket,
  type TaskBucket,
} from "@/lib/crm/tasks";
import { todayISO } from "@/lib/crm/tasks";
import type { CrmTask, TaskPriority } from "@/types/crm";

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
];

const DUE_TONE: Record<TaskBucket, string> = {
  overdue: "text-red-600 font-medium",
  today: "text-amber-700 font-medium",
  upcoming: "text-gray-500",
  no_date: "text-gray-400",
  done: "text-gray-400",
};

// ── One task ─────────────────────────────────────────────────────────────────

function TaskRow({ task, showLinks, onEdit }: { task: CrmTask; showLinks: boolean; onEdit: (t: CrmTask) => void }) {
  const { setTaskDone, ownerName, opportunities, accountById } = useCrm();
  const bucket = taskBucket(task);
  const done = task.status === "done";
  const opportunity = task.opportunity_id ? opportunities.find((o) => o.id === task.opportunity_id) : undefined;
  const account = accountById(opportunity?.account_id ?? task.account_id);

  const toggle = async () => {
    try {
      await setTaskDone(task.id, !done);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <li className="group flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={done ? "Mark as not done" : "Mark as done"}
        className={`mt-0.5 w-[18px] h-[18px] flex-shrink-0 rounded-full border flex items-center justify-center transition-colors ${
          done ? "bg-brand-green border-brand-green text-white" : "border-gray-300 hover:border-brand-green text-transparent hover:text-green-700"
        }`}
      >
        <Check size={11} strokeWidth={3} />
      </button>

      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={() => onEdit(task)}
          className={`block max-w-full whitespace-pre-wrap text-left text-[13px] leading-5 break-words ${done ? "text-gray-400 line-through" : "text-gray-900"} hover:underline`}
        >
          {task.title}
        </button>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-gray-500 mt-0.5">
          <span className={DUE_TONE[bucket]}>{dueLabel(task)}</span>
          {showLinks && opportunity && (
            <>
              <span className="text-gray-300">·</span>
              <Link href={`/crm/projects/${opportunity.id}`} className="text-green-700 hover:underline truncate max-w-[220px]">
                {opportunity.name}
              </Link>
            </>
          )}
          {showLinks && account && (
            <>
              <span className="text-gray-300">·</span>
              <span className="truncate max-w-[160px]">{account.name}</span>
            </>
          )}
        </p>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0 pt-0.5">
        {task.priority === "high" && !done && (
          <Pill tone="red">
            <Flag size={10} className="mr-1" /> High
          </Pill>
        )}
        {task.assigned_to && <Avatar name={ownerName(task.assigned_to)} size={20} />}
      </div>
    </li>
  );
}

// ── Quick add ────────────────────────────────────────────────────────────────

export function TaskQuickAdd({
  defaults,
  showProject,
}: {
  defaults: { opportunityId?: string | null; accountId?: string | null; contactId?: string | null };
  /** Lets the user link the task to a project (used on the main Tasks page). */
  showProject?: boolean;
}) {
  const { createTask, userId, opportunities } = useCrm();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [assignee, setAssignee] = useState<string | null>(userId);
  const [project, setProject] = useState<string | null>(defaults.opportunityId ?? null);
  const [saving, setSaving] = useState(false);

  const projectOptions = useMemo(
    () => opportunities.map((o) => ({ value: o.id, label: o.name })),
    [opportunities]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await createTask({
        title,
        due_date: due || null,
        assigned_to: assignee,
        opportunity_id: showProject ? project : defaults.opportunityId ?? null,
        account_id: defaults.accountId ?? null,
        contact_id: defaults.contactId ?? null,
      });
      setTitle("");
      setDue("");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="m-4 space-y-3 rounded-md border border-gray-200 bg-gray-50/60 p-3"
    >
      <label className="block space-y-1 text-xs font-medium text-gray-700">
        <span>Task</span>
        <textarea rows={2}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs to be done?"
          aria-label="Task title"
          className={`${inputClass} font-normal resize-y`}
        />
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-3">
        <label className="min-w-0 space-y-1 text-xs font-medium text-gray-700">
          <span>Assigned to</span>
          <OwnerSelect value={assignee} onChange={setAssignee} className={`${selectClass} w-full font-normal`} />
        </label>
        <label className="min-w-0 space-y-1 text-xs font-medium text-gray-700">
          <span>Due date</span>
          <input
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            className={`${inputClass} h-8 min-w-0 font-normal`}
          />
        </label>
        {showProject && (
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-medium text-gray-700">Project</div>
            <SearchSelect value={project} options={projectOptions} onChange={setProject} emptyLabel="No project" placeholder="Search projects…" />
          </div>
        )}
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={saving || !title.trim()} className={btnPrimary}>
          {saving ? "Adding…" : "Add task"}
        </button>
      </div>
    </form>
  );
}

// ── Edit modal ───────────────────────────────────────────────────────────────

export function TaskEditModal({ task, onClose }: { task: CrmTask; onClose: () => void }) {
  const { updateTask, deleteTask, opportunities } = useCrm();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [due, setDue] = useState(task.due_date ?? "");
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [assignee, setAssignee] = useState<string | null>(task.assigned_to);
  const [project, setProject] = useState<string | null>(task.opportunity_id);
  const [saving, setSaving] = useState(false);
  const projectOptions = useMemo(() => opportunities.map((o) => ({ value: o.id, label: o.name })), [opportunities]);

  const save = async () => {
    if (!title.trim()) {
      toast.error("A task needs a title");
      return;
    }
    setSaving(true);
    try {
      const linked = project ? opportunities.find((o) => o.id === project) : undefined;
      await updateTask(task.id, {
        title,
        notes: notes.trim() || null,
        due_date: due || null,
        priority,
        assigned_to: assignee,
        opportunity_id: project,
        ...(linked && project !== task.opportunity_id
          ? { account_id: linked.account_id, contact_id: linked.contact_id }
          : {}),
      });
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("Delete this task?")) return;
    try {
      await deleteTask(task.id);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <CrmModal
      title="Edit task"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={() => void remove()} className={`${btnDanger} mr-auto`}>
            <Trash2 size={14} /> Delete
          </button>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" onClick={() => void save()} disabled={saving} className={btnPrimary}>
            {saving ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Title" required>
          <textarea rows={2} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Due date">
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Priority">
            <select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className={inputClass}>
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Assigned to">
          <OwnerSelect value={assignee} onChange={setAssignee} />
        </Field>
        <Field label="Project">
          <SearchSelect value={project} options={projectOptions} onChange={setProject} emptyLabel="No project" placeholder="Search projects…" />
        </Field>
        <Field label="Notes">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} />
        </Field>
      </div>
    </CrmModal>
  );
}

// ── Lists ────────────────────────────────────────────────────────────────────

function TaskGroup({
  title,
  tone,
  tasks,
  showLinks,
  onEdit,
}: {
  title: string;
  tone?: string;
  tasks: CrmTask[];
  showLinks: boolean;
  onEdit: (t: CrmTask) => void;
}) {
  if (tasks.length === 0) return null;
  return (
    <section>
      <h3 className={`px-4 h-8 flex items-center gap-1.5 bg-gray-50 border-y border-gray-100 first:border-t-0 text-[11px] font-medium uppercase tracking-wide ${tone ?? "text-gray-500"}`}>
        {title}
        <span className="text-gray-400 font-normal">{tasks.length}</span>
      </h3>
      <ul className="divide-y divide-gray-100">
        {tasks.map((t) => (
          <TaskRow key={t.id} task={t} showLinks={showLinks} onEdit={onEdit} />
        ))}
      </ul>
    </section>
  );
}

/** Tasks for one project / account / contact, with quick add. Used on the detail pages. */
export function TaskPanel({
  filter,
}: {
  filter: { opportunityId?: string | null; accountId?: string | null; contactId?: string | null };
}) {
  const { tasks, tasksReady } = useCrm();
  const [editing, setEditing] = useState<CrmTask | null>(null);
  const [showDone, setShowDone] = useState(false);

  const mine = useMemo(
    () =>
      tasks
        .filter((t) =>
          filter.opportunityId
            ? t.opportunity_id === filter.opportunityId
            : filter.contactId
              ? t.contact_id === filter.contactId
              : filter.accountId
                ? t.account_id === filter.accountId
                : false
        )
        .sort(compareTasks),
    [tasks, filter.opportunityId, filter.contactId, filter.accountId]
  );
  const open = mine.filter((t) => t.status === "open");
  const done = mine.filter((t) => t.status === "done");

  if (!tasksReady) {
    return (
      <div className="p-4">
        <MigrationNotice what="tasks" />
      </div>
    );
  }

  return (
    <div>
      <TaskQuickAdd defaults={filter} />
      {open.length === 0 && done.length === 0 && (
        <EmptyState icon={CheckSquare} title="No tasks yet" description="Add a follow-up above so nothing slips." />
      )}
      {open.length > 0 && (
        <ul className="divide-y divide-gray-100">
          {open.map((t) => (
            <TaskRow key={t.id} task={t} showLinks={!filter.opportunityId} onEdit={setEditing} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <div className="border-t border-gray-100">
          <button
            type="button"
            onClick={() => setShowDone((s) => !s)}
            className="w-full px-4 h-9 text-left text-xs text-gray-500 hover:text-gray-900"
          >
            {showDone ? "Hide" : "Show"} completed ({done.length})
          </button>
          {showDone && (
            <ul className="divide-y divide-gray-100">
              {done.map((t) => (
                <TaskRow key={t.id} task={t} showLinks={!filter.opportunityId} onEdit={setEditing} />
              ))}
            </ul>
          )}
        </div>
      )}
      {editing && <TaskEditModal task={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ── The Tasks page ───────────────────────────────────────────────────────────

type TaskTab = "open" | "overdue" | "today" | "upcoming" | "done";
type Scope = "mine" | "everyone";

export default function TasksView() {
  const { tasks, tasksReady, userId, opportunities, accountById } = useCrm();
  const [tab, setTab] = useState<TaskTab>("open");
  const [scope, setScope] = useState<Scope>("mine");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CrmTask | null>(null);

  const today = todayISO();
  const q = search.trim().toLowerCase();

  const scoped = useMemo(
    () =>
      tasks.filter((t) => {
        if (scope === "mine" && t.assigned_to !== userId) return false;
        if (!q) return true;
        const opp = t.opportunity_id ? opportunities.find((o) => o.id === t.opportunity_id) : undefined;
        const haystack = `${t.title} ${t.notes ?? ""} ${opp?.name ?? ""} ${accountById(opp?.account_id ?? t.account_id)?.name ?? ""}`;
        return haystack.toLowerCase().includes(q);
      }),
    [tasks, scope, userId, q, opportunities, accountById]
  );

  const buckets = useMemo(() => {
    const by: Record<TaskBucket, CrmTask[]> = { overdue: [], today: [], upcoming: [], no_date: [], done: [] };
    for (const t of scoped) by[taskBucket(t, today)].push(t);
    for (const key of Object.keys(by) as TaskBucket[]) by[key].sort(compareTasks);
    return by;
  }, [scoped, today]);

  const openCount = buckets.overdue.length + buckets.today.length + buckets.upcoming.length + buckets.no_date.length;

  if (!tasksReady) {
    return (
      <div className="max-w-2xl">
        <MigrationNotice what="tasks" />
      </div>
    );
  }

  const tabs: { id: TaskTab; label: string }[] = [
    { id: "open", label: `All open · ${openCount}` },
    { id: "overdue", label: `Overdue · ${buckets.overdue.length}` },
    { id: "today", label: `Today · ${buckets.today.length}` },
    { id: "upcoming", label: `Upcoming · ${buckets.upcoming.length}` },
    { id: "done", label: `Completed · ${buckets.done.length}` },
  ];

  const flat: CrmTask[] =
    tab === "overdue" ? buckets.overdue : tab === "today" ? buckets.today : tab === "upcoming" ? buckets.upcoming : buckets.done;

  return (
    <section className={`${surface.card} overflow-hidden`}>
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2 pb-0 border-b border-gray-200">
        <div className="flex-1 min-w-0 overflow-x-auto">
          <TabBar tabs={tabs} active={tab} onChange={setTab} />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Segmented<Scope>
            ariaLabel="Whose tasks"
            value={scope}
            onChange={setScope}
            options={[
              { value: "mine", label: "My tasks" },
              { value: "everyone", label: "Everyone" },
            ]}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter tasks…"
            aria-label="Search tasks"
            className={`${inputClass} !w-[180px]`}
          />
        </div>
      </div>

      <TaskQuickAdd defaults={{}} showProject />

      {tab === "open" ? (
        openCount === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title={scope === "mine" ? "You're all caught up" : "No open tasks"}
            description="Add a task above to track your next follow-up."
          />
        ) : (
          <div>
            <TaskGroup title={TASK_BUCKET_LABELS.overdue} tone="text-red-600" tasks={buckets.overdue} showLinks onEdit={setEditing} />
            <TaskGroup title={TASK_BUCKET_LABELS.today} tone="text-amber-700" tasks={buckets.today} showLinks onEdit={setEditing} />
            <TaskGroup title={TASK_BUCKET_LABELS.upcoming} tasks={buckets.upcoming} showLinks onEdit={setEditing} />
            <TaskGroup title={TASK_BUCKET_LABELS.no_date} tasks={buckets.no_date} showLinks onEdit={setEditing} />
          </div>
        )
      ) : flat.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={`No ${tab === "done" ? "completed" : tab} tasks`}
          description={tab === "overdue" ? "Nothing is past due." : undefined}
        />
      ) : (
        <ul className="divide-y divide-gray-100">
          {flat.map((t) => (
            <TaskRow key={t.id} task={t} showLinks onEdit={setEditing} />
          ))}
        </ul>
      )}

      {editing && <TaskEditModal task={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
