import type { CrmContact, StageKind } from "@/types/crm";

export const DEFAULT_STAGES: { name: string; probability: number; kind: StageKind }[] = [
  { name: "New Lead", probability: 10, kind: "open" },
  { name: "Qualified", probability: 25, kind: "open" },
  { name: "Proposal Presentation", probability: 50, kind: "open" },
  { name: "Negotiation", probability: 75, kind: "open" },
  { name: "Closed Won", probability: 100, kind: "won" },
  { name: "Closed Lost", probability: 0, kind: "lost" },
];

export const ACCOUNT_TYPES: { value: string; label: string }[] = [
  { value: "prospect", label: "Prospect" },
  { value: "customer", label: "Customer" },
  { value: "partner", label: "Partner" },
  { value: "vendor", label: "Vendor" },
  { value: "other", label: "Other" },
];

export const CONTACT_ROLES: { value: string; label: string }[] = [
  { value: "decision_maker", label: "Decision maker" },
  { value: "champion", label: "Champion" },
  { value: "influencer", label: "Influencer" },
  { value: "user", label: "User" },
  { value: "gatekeeper", label: "Gatekeeper" },
  { value: "other", label: "Other" },
];

export const STAGE_KIND_LABELS: Record<StageKind, string> = {
  open: "Open",
  won: "Closed won",
  lost: "Closed lost",
};

export function labelFor(options: { value: string; label: string }[], value: string | null | undefined): string {
  if (!value) return "";
  return options.find((o) => o.value === value)?.label ?? value;
}

export function formatMoney(value: number | null | undefined): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

/** $11K, $1.1M — used on kanban cards and column totals. */
export function formatMoneyCompact(value: number | null | undefined): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(Number(value) || 0);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  // Plain dates (YYYY-MM-DD) must not shift a day in negative UTC offsets.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Display name for a contact: explicit name, else "First Last". */
export function contactDisplayName(
  contact: Pick<CrmContact, "name" | "first_name" | "last_name">
): string {
  const explicit = contact.name?.trim();
  if (explicit) return explicit;
  return [contact.first_name, contact.last_name].filter(Boolean).join(" ").trim();
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Empty / whitespace-only strings become null so optional columns stay clean. */
export function blankToNull(value: string | null | undefined): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed ? trimmed : null;
}
