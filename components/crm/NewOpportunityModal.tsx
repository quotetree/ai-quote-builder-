"use client";

import { useMemo, useState } from "react";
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

  // Contacts of the chosen account first; with no account chosen, every contact is offered.
  const contactOptions = useMemo(() => {
    const pool = accountId ? contacts.filter((c) => c.account_id === accountId) : contacts;
    return pool.map((c) => ({
      value: c.id,
      label: contactDisplayName(c),
      sublabel: c.title ?? undefined,
    }));
  }, [contacts, accountId]);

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
      toast.error("Opportunity name is required");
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
          ? `Created "${opportunity.name}" and its project folder`
          : `Created "${opportunity.name}"`
      );
      if (createProject && !opportunity.project_id) {
        toast.error("The project folder couldn't be created yet — you can create it from the opportunity page.");
      }
      onCreated?.(opportunity);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <CrmModal
      title="New Opportunity"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form="new-opportunity-form" disabled={saving} className={btnPrimary}>
            {saving ? "Creating…" : "Create Opportunity"}
          </button>
        </>
      }
    >
      <form id="new-opportunity-form" onSubmit={submit} className="space-y-4">
        <Field label="Opportunity name" required>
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
            emptyLabel="No account yet"
            placeholder="Search accounts…"
          />
        </Field>
        <Field label="Primary contact">
          <SearchSelect
            value={contactId}
            options={contactOptions}
            onChange={handleContactChange}
            emptyLabel="No contact yet"
            placeholder="Search contacts…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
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
        <div className="grid grid-cols-2 gap-4">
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
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} />
        </Field>
        <label className="flex items-start gap-2.5 p-3 bg-green-50 border border-green-200 rounded-lg cursor-pointer">
          <input
            type="checkbox"
            checked={createProject}
            onChange={(e) => setCreateProject(e.target.checked)}
            className="mt-0.5 accent-green-700"
          />
          <span>
            <span className="block text-sm font-medium text-gray-900">Create a project folder for this opportunity</span>
            <span className="block text-xs text-gray-500 mt-0.5">
              Adds a project (where your quotes and proposal live) with the client details already filled in.
            </span>
          </span>
        </label>
      </form>
    </CrmModal>
  );
}
