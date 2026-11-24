"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";

// ── Class tokens ─────────────────────────────────────────────────────────────

export const inputClass =
  "w-full px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-green-600/25 focus:border-green-600 disabled:opacity-50 disabled:bg-gray-50";

export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-brand-green rounded-lg hover:bg-brand-green-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors";

export const btnSecondary =
  "inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors";

export const btnDanger =
  "inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors";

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
      {hint && <span className="block text-xs text-gray-400 mt-1">{hint}</span>}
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
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} max-h-[92vh] flex flex-col bg-white rounded-xl shadow-2xl overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 flex-shrink-0">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className={btnSecondary} type="button">
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-gray-200 flex-shrink-0">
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
}: {
  value: string | null;
  options: SearchSelectOption[];
  onChange: (value: string | null) => void;
  placeholder?: string;
  /** Label for the "no selection" row, e.g. "No account yet". */
  emptyLabel?: string;
  disabled?: boolean;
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
          className={`${inputClass} pr-8 ${!open && !selected ? "placeholder-gray-500" : ""}`}
        />
        <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white rounded-lg shadow-xl border border-gray-200 overflow-hidden">
          <ul className="max-h-56 overflow-y-auto py-1">
            <li>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(null);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-sm text-gray-500 hover:bg-gray-50 flex items-center justify-between"
              >
                {emptyLabel}
                {!value && <Check size={14} className="text-green-600" />}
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
                  className="w-full text-left px-3 py-2 hover:bg-green-50 flex items-center justify-between gap-2"
                >
                  <span className="min-w-0">
                    <span className="block text-sm text-gray-900 truncate">{o.label}</span>
                    {o.sublabel && <span className="block text-xs text-gray-400 truncate">{o.sublabel}</span>}
                  </span>
                  {o.value === value && <Check size={14} className="text-green-600 flex-shrink-0" />}
                </button>
              </li>
            ))}
            {filtered.length === 0 && <li className="px-3 py-2 text-sm text-gray-400">No matches</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Small pills / avatars ────────────────────────────────────────────────────

export function Pill({
  children,
  tone = "gray",
}: {
  children: React.ReactNode;
  tone?: "gray" | "green" | "red" | "blue" | "amber";
}) {
  const tones: Record<string, string> = {
    gray: "bg-gray-100 text-gray-600 border-gray-200",
    green: "bg-green-50 text-green-700 border-green-200",
    red: "bg-red-50 text-red-700 border-red-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md border ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function CloseButton({ onClick, label = "Close" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="p-1 text-gray-400 hover:text-gray-600">
      <X size={16} />
    </button>
  );
}
