"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Database, MoreHorizontal, X, type LucideIcon } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";

/* ════════════════════════════════════════════════════════════════════════════
 * CRM design tokens
 *
 * One place that defines how the CRM looks. Every CRM screen composes these
 * instead of hand-rolling Tailwind strings.
 *
 *   Type      13px body · 12px secondary/labels · 11px meta · 17px page title
 *   Weights   medium for titles, regular for body (no bold headings)
 *   Controls  32px tall, 6px radius, 1px gray borders, forest-green focus
 *   Surfaces  white cards, 1px gray-200 border, no shadow (popovers only)
 * ══════════════════════════════════════════════════════════════════════════ */

export const text = {
  pageTitle: "text-[17px] leading-6 font-medium tracking-tight text-gray-900",
  sectionTitle: "text-[13px] font-medium text-gray-900",
  body: "text-[13px] leading-5 text-gray-900",
  secondary: "text-[13px] leading-5 text-gray-500",
  label: "text-xs text-gray-500",
  meta: "text-[11px] text-gray-400",
  eyebrow: "text-[11px] font-medium uppercase tracking-wide text-gray-400",
};

export const surface = {
  card: "bg-white border border-gray-200 rounded-lg",
  popover: "bg-white border border-gray-200 rounded-md shadow-lg",
  divider: "border-gray-200",
};

const focusRing = "focus:outline-none focus:border-green-600 focus:ring-1 focus:ring-green-600";

export const inputClass = `w-full px-2.5 py-[5px] text-[13px] leading-5 bg-white border border-gray-300 rounded-md text-gray-900 placeholder-gray-400 ${focusRing} disabled:opacity-50 disabled:bg-gray-50`;

/** Select/inputs that look like plain text until hovered — used for inline editing on detail pages. */
export const inlineControlClass = `w-[calc(100%+0.5rem)] -ml-2 px-2 py-[5px] text-[13px] leading-5 text-gray-900 bg-transparent border border-transparent rounded-md hover:border-gray-200 hover:bg-gray-50 ${focusRing} focus:bg-white`;

/** Same as above for <select>, which carries ~4px of native left padding. */
export const inlineSelectClass = `${inlineControlClass} !pl-1`;

const btnBase =
  "inline-flex items-center justify-center gap-1.5 h-8 px-3 text-[13px] font-medium rounded-md whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600/30";

export const btnPrimary = `${btnBase} text-white bg-brand-green hover:bg-brand-green-dark`;
export const btnSecondary = `${btnBase} text-gray-700 bg-white border border-gray-300 hover:bg-gray-50`;
export const btnGhost = `${btnBase} text-gray-600 hover:bg-gray-100 hover:text-gray-900`;
export const btnDanger = `${btnBase} text-red-600 bg-white border border-red-200 hover:bg-red-50`;
export const btnIcon =
  "inline-flex items-center justify-center h-8 w-8 rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600/30";

/** Compact select used for toolbar filters. */
export const selectClass = `h-8 pl-2.5 pr-7 text-[13px] bg-white border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 ${focusRing}`;

// ── Page chrome ──────────────────────────────────────────────────────────────

/** Consistent outer padding and max width for every CRM page. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="px-4 sm:px-6 py-5 max-w-[1480px] mx-auto">{children}</div>;
}

export interface Crumb {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 mb-2 min-w-0">
      {items.map((c, i) => (
        <span key={`${c.label}-${i}`} className="flex items-center gap-1 min-w-0">
          {i > 0 && <ChevronRight size={12} className="text-gray-300 flex-shrink-0" />}
          {c.href ? (
            <Link href={c.href} className="text-xs text-gray-500 hover:text-gray-900 hover:underline truncate">
              {c.label}
            </Link>
          ) : (
            <span className="text-xs text-gray-400 truncate">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

/** Compact record header: breadcrumbs, name + badges, one line of context, actions on the right. */
export function PageHeader({
  breadcrumbs,
  title,
  badges,
  subtitle,
  actions,
}: {
  breadcrumbs: Crumb[];
  title: string;
  badges?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-4">
      <Breadcrumbs items={breadcrumbs} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className={`${text.pageTitle} break-words`}>{title}</h1>
            {badges}
          </div>
          {subtitle && <div className={`${text.secondary} mt-0.5`}>{subtitle}</div>}
        </div>
        {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

// ── Overflow menu ────────────────────────────────────────────────────────────

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** "More" (…) menu. Destructive items are separated and shown in red. */
export function OverflowMenu({ items, label = "More actions" }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const regular = items.filter((i) => !i.danger);
  const danger = items.filter((i) => i.danger);

  const renderItem = (item: MenuItem) => {
    const Icon = item.icon;
    return (
      <button
        key={item.label}
        type="button"
        role="menuitem"
        disabled={item.disabled}
        onClick={() => {
          setOpen(false);
          item.onClick();
        }}
        className={`w-full flex items-center gap-2 px-3 py-1.5 text-[13px] text-left disabled:opacity-50 ${
          item.danger ? "text-red-600 hover:bg-red-50" : "text-gray-700 hover:bg-gray-50"
        }`}
      >
        {Icon && <Icon size={14} className="flex-shrink-0" />}
        {item.label}
      </button>
    );
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`${btnIcon} border border-gray-300 ${open ? "bg-gray-100" : "bg-white"}`}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div role="menu" className={`absolute right-0 top-full mt-1 z-30 w-52 py-1 ${surface.popover}`}>
          {regular.map(renderItem)}
          {regular.length > 0 && danger.length > 0 && <div className="my-1 border-t border-gray-100" />}
          {danger.map(renderItem)}
        </div>
      )}
    </div>
  );
}

// ── Segmented control & tabs ─────────────────────────────────────────────────

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex h-8 p-0.5 bg-gray-100 rounded-md">
      {options.map((o) => {
        const Icon = o.icon;
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-1.5 px-2.5 text-[13px] font-medium rounded transition-colors ${
              active ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"
            }`}
          >
            {Icon && <Icon size={13} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" className="flex gap-1 px-3 border-b border-gray-200">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === active}
          onClick={() => onChange(t.id)}
          className={`h-10 px-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors ${
            t.id === active
              ? "border-brand-green text-gray-900"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ── Form field wrapper ───────────────────────────────────────────────────────

export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-600 mb-1">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
      {hint && <span className={`block ${text.meta} mt-1`}>{hint}</span>}
    </label>
  );
}

// ── Modal shell ──────────────────────────────────────────────────────────────

export function CrmModal({
  title,
  onClose,
  children,
  footer,
  maxWidth = "max-w-lg",
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white rounded-lg shadow-xl overflow-hidden`}
      >
        <div className="flex items-center justify-between h-12 pl-4 pr-2 border-b border-gray-200 flex-shrink-0">
          <h2 className={text.sectionTitle}>{title}</h2>
          <button onClick={onClose} className={btnIcon} type="button" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 bg-gray-50 flex-shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Owner dropdown ───────────────────────────────────────────────────────────

export function OwnerSelect({
  value,
  onChange,
  disabled,
  className,
}: {
  value: string | null;
  onChange: (userId: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { members } = useCrm();
  return (
    <select
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
      className={className ?? inputClass}
    >
      <option value="">Unassigned</option>
      {members.map((m) => (
        <option key={m.user_id} value={m.user_id}>
          {m.full_name?.trim() || m.email || "Unknown user"}
        </option>
      ))}
    </select>
  );
}

// ── Type-to-search select ────────────────────────────────────────────────────

export interface SearchSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

export function SearchSelect({
  value,
  options,
  onChange,
  placeholder = "Search…",
  emptyLabel = "None",
  disabled,
  inline,
}: {
  value: string | null;
  options: SearchSelectOption[];
  onChange: (value: string | null) => void;
  placeholder?: string;
  /** Label for the "no selection" row, e.g. "No account yet". */
  emptyLabel?: string;
  disabled?: boolean;
  /** Renders like plain text until hovered (detail pages). */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? options.filter((o) => `${o.label} ${o.sublabel ?? ""}`.toLowerCase().includes(q))
      : options;
    return list.slice(0, 50);
  }, [options, query]);

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          disabled={disabled}
          autoComplete="off"
          value={open ? query : selected?.label ?? ""}
          placeholder={open ? placeholder : emptyLabel}
          onFocus={() => {
            setQuery("");
            setOpen(true);
          }}
          onBlur={() => setOpen(false)}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") (e.target as HTMLInputElement).blur();
          }}
          className={`${inline ? inlineControlClass : inputClass} pr-7 ${
            !open && !selected ? "placeholder-gray-400" : ""
          }`}
        />
        <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
      </div>

      {open && (
        <div className={`absolute left-0 right-0 top-full mt-1 z-30 overflow-hidden ${surface.popover}`}>
          <ul className="max-h-56 overflow-y-auto py-1">
            <li>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(null);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 text-[13px] text-gray-500 hover:bg-gray-50 flex items-center justify-between"
              >
                {emptyLabel}
                {!value && <Check size={13} className="text-green-700" />}
              </button>
            </li>
            {filtered.map((o) => (
              <li key={o.value}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-50 flex items-center justify-between gap-2"
                >
                  <span className="min-w-0 flex items-baseline gap-2">
                    <span className="text-[13px] text-gray-900 truncate">{o.label}</span>
                    {o.sublabel && <span className="text-xs text-gray-400 truncate">{o.sublabel}</span>}
                  </span>
                  {o.value === value && <Check size={13} className="text-green-700 flex-shrink-0" />}
                </button>
              </li>
            ))}
            {filtered.length === 0 && <li className="px-3 py-1.5 text-[13px] text-gray-400">No matches</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Pills, avatars, stats, empty states ──────────────────────────────────────

export function Pill({
  children,
  tone = "gray",
}: {
  children: React.ReactNode;
  tone?: "gray" | "green" | "red" | "blue" | "amber";
}) {
  const tones: Record<string, string> = {
    gray: "bg-gray-100 text-gray-600",
    green: "bg-green-50 text-green-800",
    red: "bg-red-50 text-red-700",
    blue: "bg-blue-50 text-blue-700",
    amber: "bg-amber-50 text-amber-700",
  };
  return (
    <span className={`inline-flex items-center px-1.5 h-5 text-[11px] font-medium rounded ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Avatar({ name, size = 20 }: { name: string; size?: number }) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const label =
    parts.length === 0 ? "?" : parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return (
    <span
      title={name}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}
      className="inline-flex items-center justify-center flex-shrink-0 rounded-full bg-green-50 text-green-800 font-medium uppercase ring-1 ring-green-100"
    >
      {label}
    </span>
  );
}

/** Inline row of headline numbers, e.g. open pipeline · won · contacts. */
export function StatStrip({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className={`flex flex-wrap ${surface.card} mb-4 divide-x divide-gray-200`}>
      {items.map((s) => (
        <div key={s.label} className="flex-1 min-w-[120px] px-4 py-2.5">
          <dt className={text.label}>{s.label}</dt>
          <dd className="text-sm font-medium text-gray-900 mt-0.5">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-6">
      {Icon && (
        <span className="mb-2.5 text-gray-300">
          <Icon size={22} strokeWidth={1.5} />
        </span>
      )}
      <p className="text-[13px] font-medium text-gray-700">{title}</p>
      {description && <p className={`${text.label} mt-0.5 max-w-xs`}>{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export const FORECAST_MIGRATION = "supabase/migrations/20261125000000_crm_forecast_and_tasks.sql";

/** Shown wherever a feature needs the forecast / tasks migration that hasn't been applied yet. */
export function MigrationNotice({ what }: { what: string }) {
  return (
    <div className="flex items-start gap-2.5 px-3 py-2.5 mb-4 rounded-md border border-amber-200 bg-amber-50">
      <Database size={15} className="text-amber-600 mt-0.5 flex-shrink-0" />
      <div className="text-[13px] leading-5 text-amber-900">
        <p className="font-medium">One-time setup needed for {what}</p>
        <p className="text-amber-800">
          Run <code className="px-1 bg-amber-100 rounded text-xs">{FORECAST_MIGRATION}</code> in the Supabase SQL editor,
          then refresh. Until then, forecast categories are estimated from each project&apos;s stage and can&apos;t be
          edited, and tasks are unavailable.
        </p>
      </div>
    </div>
  );
}

export function CloseButton({ onClick, label = "Close" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className={btnIcon}>
      <X size={15} />
    </button>
  );
}
