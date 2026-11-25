import type { CrmTask } from "@/types/crm";
import { formatDate } from "@/lib/crm/constants";

const pad = (n: number) => String(n).padStart(2, "0");

function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseISODate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO(): string {
  return toISODate(new Date());
}

/** Days from today to `date` (negative when past). */
export function daysFromToday(date: string, today: string = todayISO()): number {
  const ms = parseISODate(date).getTime() - parseISODate(today).getTime();
  return Math.round(ms / 86_400_000);
}

export type TaskBucket = "overdue" | "today" | "upcoming" | "no_date" | "done";

export const TASK_BUCKET_LABELS: Record<TaskBucket, string> = {
  overdue: "Overdue",
  today: "Due today",
  upcoming: "Upcoming",
  no_date: "No due date",
  done: "Completed",
};

export function taskBucket(task: Pick<CrmTask, "status" | "due_date">, today: string = todayISO()): TaskBucket {
  if (task.status === "done") return "done";
  if (!task.due_date) return "no_date";
  const due = task.due_date.slice(0, 10);
  if (due < today) return "overdue";
  if (due === today) return "today";
  return "upcoming";
}

/** "3 days overdue", "Today", "Tomorrow", "Fri, Nov 28". */
export function dueLabel(task: Pick<CrmTask, "status" | "due_date">, today: string = todayISO()): string {
  if (!task.due_date) return "No due date";
  const diff = daysFromToday(task.due_date, today);
  if (task.status === "done") return formatDate(task.due_date);
  if (diff < -1) return `${-diff} days overdue`;
  if (diff === -1) return "Yesterday";
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return formatDate(task.due_date);
}

/** Open tasks first by due date (undated last); done tasks newest first. */
export function compareTasks(a: CrmTask, b: CrmTask): number {
  if (a.status !== b.status) return a.status === "open" ? -1 : 1;
  if (a.status === "done") return (b.completed_at ?? "").localeCompare(a.completed_at ?? "");
  if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date) || a.created_at.localeCompare(b.created_at);
  if (a.due_date) return -1;
  if (b.due_date) return 1;
  return b.created_at.localeCompare(a.created_at);
}
