"use client";

import { useMemo, useState } from "react";
import NewAccountModal from "./NewAccountModal";
import NewContactModal from "./NewContactModal";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import {
  CrmModal,
  Field,
  OwnerSelect,
  SearchSelect,
  btnPrimary,
  btnSecondary,
  inputClass,
} from "@/components/crm/ui";
import { blankToNull, contactDisplayName } from "@/lib/crm/constants";
import type { CrmOpportunity } from "@/types/crm";

export default function NewOpportunityModal({
  onClose,
  onCreated,
  defaultAccountId = null,
  defaultContactId = null,
  defaultStageId = null,
}: {
  onClose: () => void;
  onCreated?: (opportunity: CrmOpportunity) => void;
  defaultAccountId?: string | null;
  defaultContactId?: string | null;
  defaultStageId?: string | null;
}) {
  const { createOpportunity, accounts, contacts, stages, contactById, userId } = useCrm();

  const [name, setName] = useState("");
  const [accountId, setAccountId] = useState<string | null>(defaultAccountId);
  const [newAccountName, setNewAccountName] = useState<string | null>(null);
  const [newContactName, setNewContactName] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(defaultContactId);
  const [stageId, setStageId] = useState<string>(
    defaultStageId ?? stages.find((s) => s.kind === "open")?.id ?? stages[0]?.id ?? ""
  );
  const [amount, setAmount] = useState("");
  const [closeDate, setCloseDate] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(userId);
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [createProject, setCreateProject] = useState(true);
  const [saving, setSaving] = useState(false);

  const accountOptions = useMemo(
    () => accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.industry ?? undefined })),
    [accounts]
  );

  // Keep a selected contact visible even if it has no account.
  const contactOptions = useMemo(() => {
    const pool = accountId ? contacts.filter((c) => c.account_id === accountId || (!c.account_id && c.id === contactId)) : contacts;
    return pool.map((c) => ({
      value: c.id,
      label: contactDisplayName(c),
      sublabel: c.title ?? undefined,
    }));
  }, [contacts, accountId, contactId]);

  const handleAccountChange = (id: string | null) => {
    setAccountId(id);
    // A contact that belongs to a different account no longer applies.
    const current = contactById(contactId);
    if (id && current && current.account_id && current.account_id !== id) setContactId(null);
  };

  const handleContactChange = (id: string | null) => {
    setContactId(id);
    // Picking a contact fills in their account when none is chosen yet.
    const picked = contactById(id);
    if (picked?.account_id && !accountId) setAccountId(picked.account_id);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Project name is required");
      return;
    }
    const parsedAmount = amount.trim() === "" ? 0 : Number(amount.replace(/[$,\s]/g, ""));
    if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
      toast.error("Enter a valid amount");
      return;
    }
    setSaving(true);
    try {
      const opportunity = await createOpportunity(
        {
          name,
          account_id: accountId,
          contact_id: contactId,
          stage_id: stageId || null,
          amount: parsedAmount,
          close_date: closeDate || null,
          owner_id: ownerId,
          source: blankToNull(source),
          notes: blankToNull(notes),
        },
        { createProject }
      );
      toast.success(
        createProject && opportunity.project_id
          ? `Created "${opportunity.name}" and its quote folder`
          : `Created "${opportunity.name}"`
      );
      if (createProject && !opportunity.project_id) {
        toast.error("The quote folder couldn't be created yet — you can create it from the project page.");
      }
      onCreated?.(opportunity);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (newContactName !== null) {
    return (
      <NewContactModal
        initialName={newContactName}
        defaultAccountId={accountId}
        onCreated={(contact) => {
          setContactId(contact.id);
          if (contact.account_id) setAccountId(contact.account_id);
        }}
        onClose={() => setNewContactName(null)}
      />
    );
  }

  if (newAccountName !== null) {
    return (
      <NewAccountModal
        initialName={newAccountName}
        onCreated={(account) => handleAccountChange(account.id)}
        onClose={() => setNewAccountName(null)}
      />
    );
  }

  return (
    <CrmModal
      title="New Project"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form="new-opportunity-form" disabled={saving} className={btnPrimary}>
            {saving ? "Creating…" : "Create Project"}
          </button>
        </>
      }
    >
      <form id="new-opportunity-form" onSubmit={submit} className="space-y-3">
        <Field label="Project name" required>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ontario dealership — camera install"
            className={inputClass}
          />
        </Field>
        <Field label="Account">
          <SearchSelect
            value={accountId}
            options={accountOptions}
            onChange={handleAccountChange}
            createAction={{ label: "Create new account", onCreate: setNewAccountName }}
            emptyLabel="No account yet"
            placeholder="Search accounts…"
          />
        </Field>
        <Field label="Primary contact">
          <SearchSelect
            value={contactId}
            options={contactOptions}
            onChange={handleContactChange}
            createAction={{ label: "Create new contact", onCreate: setNewContactName }}
            emptyLabel="No contact yet"
            placeholder="Search contacts…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Stage">
            <select value={stageId} onChange={(e) => setStageId(e.target.value)} className={inputClass}>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount">
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="$0"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Expected close date">
            <input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Owner">
            <OwnerSelect value={ownerId} onChange={setOwnerId} />
          </Field>
        </div>
        <Field label="Source">
          <input value={source} onChange={(e) => setSource(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Notes">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputClass} />
        </Field>
        <label className="flex items-start gap-2.5 px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-md cursor-pointer">
          <input
            type="checkbox"
            checked={createProject}
            onChange={(e) => setCreateProject(e.target.checked)}
            className="mt-0.5 accent-green-700"
          />
          <span>
            <span className="block text-[13px] font-medium text-gray-900">Create a quote folder</span>
            <span className="block text-xs text-gray-500 mt-0.5">
              Adds a project for quotes and the proposal, with client details already filled in.
            </span>
          </span>
        </label>
      </form>
    </CrmModal>
  );
}
