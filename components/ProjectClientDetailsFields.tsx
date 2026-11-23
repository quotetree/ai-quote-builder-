"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useClientSuggestions } from "@/hooks/useClientSuggestions";
import type { ProjectClientDetails, ProjectDetailKey } from "@/lib/proposal/standardFields";

interface SuggestOption {
  value: string;
  /** Secondary text, e.g. the company a contact belongs to. */
  hint?: string;
}

interface SuggestInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Called when the user picks one of the saved options. */
  onPick?: (option: SuggestOption) => void;
  /**
   * When provided, a "+ Add new" row appears while typing a value that isn't saved yet.
   * Clicking it saves the typed value immediately.
   */
  onAddNew?: (value: string) => void;
  options: SuggestOption[];
  /** Heading above the saved matches, e.g. "Saved contacts". */
  groupLabel?: string;
  /** Shown when typing finds no saved match, e.g. "No saved accounts found". */
  emptyText?: string;
  placeholder?: string;
  disabled?: boolean;
}

const INPUT_CLASS =
  "w-full px-4 py-3 bg-gray-100 rounded-xl text-sm placeholder-gray-400 border border-transparent focus:border-gray-300 focus:outline-none focus:ring-0 disabled:opacity-50 transition-all";

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function SuggestInput({
  label,
  value,
  onChange,
  onPick,
  onAddNew,
  options,
  groupLabel = "Saved",
  emptyText,
  placeholder,
  disabled,
}: SuggestInputProps) {
  const [open, setOpen] = useState(false);

  const typed = value.trim();
  const exactMatch = typed !== "" && options.some((o) => sameText(o.value, typed));

  const filtered = useMemo(() => {
    const query = typed.toLowerCase();
    return options
      .filter((o) => {
        const v = o.value.toLowerCase();
        // Hide the option that's already typed in full.
        return v !== query && v.includes(query);
      })
      .slice(0, 8);
  }, [options, typed]);

  const showAddNew = !!onAddNew && typed !== "" && !exactMatch;
  const showEmpty = !!emptyText && typed !== "" && filtered.length === 0 && !exactMatch;
  const showDropdown = open && (showAddNew || filtered.length > 0 || showEmpty);

  return (
    <div className="relative text-left">
      <label className="block text-xs font-medium text-gray-500 mb-1.5 px-1">{label}</label>
      <input
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        className={INPUT_CLASS}
      />

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden">
          {showAddNew && (
            <button
              type="button"
              // mousedown (not click) so it fires before the input's blur closes the list
              onMouseDown={(e) => {
                e.preventDefault();
                onAddNew?.(typed);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2.5 flex items-center gap-2 text-green-600 hover:bg-green-50 transition-colors border-b border-gray-200 font-medium text-sm"
            >
              <Plus size={16} />
              <span>Add new</span>
              <span className="text-gray-400 font-normal truncate">“{typed}”</span>
            </button>
          )}

          {filtered.length > 0 && (
            <>
              <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                {groupLabel}
              </div>
              <ul className="max-h-56 overflow-y-auto">
                {filtered.map((option) => (
                  <li key={`${option.value}|${option.hint ?? ""}`}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onChange(option.value);
                        onPick?.(option);
                        setOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-green-50 transition-colors border-b border-gray-100 last:border-0"
                    >
                      <p className="text-sm font-medium text-gray-900 truncate">{option.value}</p>
                      {option.hint && (
                        <p className="text-xs text-gray-400 truncate mt-0.5">{option.hint}</p>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {showEmpty && filtered.length === 0 && (
            <p className="px-3 py-3 text-sm text-gray-400">{emptyText}</p>
          )}
        </div>
      )}
    </div>
  );
}

function dedupe(options: SuggestOption[]): SuggestOption[] {
  const seen = new Set<string>();
  return options.filter((o) => {
    const key = `${o.value.toLowerCase()}|${(o.hint ?? "").toLowerCase()}`;
    if (!o.value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface ProjectClientDetailsFieldsProps {
  value: ProjectClientDetails;
  onChange: (next: ProjectClientDetails) => void;
  disabled?: boolean;
}

/**
 * Client / sender / installation fields for the Create Project sheet.
 * Anything entered here is stored on the project and fills the matching
 * standard fields in the proposal builder automatically. The client name and
 * company are also saved as a contact and account so they're suggested next time.
 */
export default function ProjectClientDetailsFields({
  value,
  onChange,
  disabled,
}: ProjectClientDetailsFieldsProps) {
  const { clients, addresses, senderNames, senderCompanies, rememberAccount, rememberContact } =
    useClientSuggestions();

  const setField = (key: ProjectDetailKey, next: string) => onChange({ ...value, [key]: next });

  // ── Existing customer dropdown (company + contact pairs) ──
  const selectedClientIndex = clients.findIndex(
    (c) => sameText(c.company, value.client_company) && sameText(c.name, value.client_name)
  );

  const handlePickCustomer = (indexStr: string) => {
    const client = clients[Number(indexStr)];
    if (!client) return;
    onChange({ ...value, client_company: client.company, client_name: client.name });
  };

  // ── Accounts (company) suggestions ──
  const companyOptions = useMemo(() => {
    const contactsByCompany = new Map<string, { company: string; names: string[] }>();
    for (const c of clients) {
      if (!c.company) continue;
      const key = c.company.toLowerCase();
      const entry = contactsByCompany.get(key) ?? { company: c.company, names: [] };
      if (c.name && !entry.names.some((n) => sameText(n, c.name))) entry.names.push(c.name);
      contactsByCompany.set(key, entry);
    }
    return Array.from(contactsByCompany.values()).map<SuggestOption>((e) => ({
      value: e.company,
      hint: e.names.slice(0, 2).join(", ") || undefined,
    }));
  }, [clients]);

  const handlePickCompany = (option: SuggestOption) => {
    const contacts = clients.filter((c) => sameText(c.company, option.value) && c.name);
    const next = { ...value, client_company: option.value };
    // One known contact at this account → fill the client name too (unless already typed).
    if (!value.client_name.trim() && contacts.length === 1) next.client_name = contacts[0].name;
    onChange(next);
  };

  // ── Contacts (client name) suggestions, narrowed to the chosen account when it's a saved one ──
  const nameOptions = useMemo(() => {
    const companyKnown = clients.some((c) => c.company && sameText(c.company, value.client_company));
    const pool = companyKnown
      ? clients.filter((c) => sameText(c.company, value.client_company))
      : clients;
    return dedupe(
      pool.filter((c) => c.name).map<SuggestOption>((c) => ({ value: c.name, hint: c.company || undefined }))
    );
  }, [clients, value.client_company]);

  const handlePickName = (option: SuggestOption) => {
    // Picking a saved contact also fills their account when it's still empty.
    if (!value.client_company.trim() && option.hint) {
      onChange({ ...value, client_name: option.value, client_company: option.hint });
    }
  };

  // ── Address suggestions: this customer's previous addresses first, then the rest ──
  const addressOptions = useMemo(() => {
    const matching = clients.filter(
      (c) =>
        c.address &&
        ((value.client_company.trim() && sameText(c.company, value.client_company)) ||
          (value.client_name.trim() && sameText(c.name, value.client_name)))
    );
    return dedupe([...matching.map((c) => c.address), ...addresses].map<SuggestOption>((a) => ({ value: a })));
  }, [clients, addresses, value.client_company, value.client_name]);

  const toOptions = (values: string[]): SuggestOption[] => values.map((v) => ({ value: v }));

  return (
    <div className="text-left">
      <div className="mb-4 px-1">
        <h2 className="text-sm font-semibold text-gray-700">Proposal details</h2>
        <p className="text-xs text-gray-400 mt-0.5">
          Optional. Anything you fill in here is added to your proposal automatically, and the
          client name and company are saved so you can pick them next time.
        </p>
      </div>

      {clients.length > 0 && (
        <div className="mb-4">
          <label className="block text-xs font-medium text-gray-500 mb-1.5 px-1">
            Existing customer
          </label>
          <select
            value={selectedClientIndex >= 0 ? String(selectedClientIndex) : ""}
            disabled={disabled}
            onChange={(e) => handlePickCustomer(e.target.value)}
            className={`${INPUT_CLASS} appearance-none cursor-pointer`}
          >
            <option value="">Select an existing customer…</option>
            {clients.map((c, i) => (
              <option key={`${c.company}|${c.name}`} value={String(i)}>
                {[c.company, c.name].filter(Boolean).join(" — ")}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SuggestInput
          label="Client name"
          value={value.client_name}
          onChange={(v) => setField("client_name", v)}
          onPick={handlePickName}
          onAddNew={(name) => void rememberContact(name, value.client_company)}
          options={nameOptions}
          groupLabel="Saved contacts"
          emptyText="No saved contacts found"
          placeholder="Jane Smith"
          disabled={disabled}
        />
        <SuggestInput
          label="Client company"
          value={value.client_company}
          onChange={(v) => setField("client_company", v)}
          onPick={handlePickCompany}
          onAddNew={(company) => void rememberAccount(company)}
          options={companyOptions}
          groupLabel="Saved accounts"
          emptyText="No saved accounts found"
          placeholder="Acme Corp"
          disabled={disabled}
        />
        <SuggestInput
          label="Sender name"
          value={value.sender_name}
          onChange={(v) => setField("sender_name", v)}
          options={toOptions(senderNames)}
          groupLabel="Previously used"
          placeholder="Your name"
          disabled={disabled}
        />
        <SuggestInput
          label="Sender company"
          value={value.sender_company}
          onChange={(v) => setField("sender_company", v)}
          options={toOptions(senderCompanies)}
          groupLabel="Previously used"
          placeholder="Your company"
          disabled={disabled}
        />
      </div>

      <div className="mt-4">
        <SuggestInput
          label="Installation address"
          value={value.installation_address}
          onChange={(v) => setField("installation_address", v)}
          options={addressOptions}
          groupLabel="Previously used"
          placeholder="123 Main St, City, State ZIP"
          disabled={disabled}
        />
      </div>
    </div>
  );
}
