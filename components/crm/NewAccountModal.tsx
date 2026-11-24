"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { CrmModal, Field, OwnerSelect, btnPrimary, btnSecondary, inputClass } from "@/components/crm/ui";
import { blankToNull } from "@/lib/crm/constants";
import type { CrmAccount } from "@/types/crm";

export default function NewAccountModal({
  onClose,
  onCreated,
  initialName = "",
}: {
  onClose: () => void;
  onCreated?: (account: CrmAccount) => void;
  initialName?: string;
}) {
  const { createAccount, userId } = useCrm();
  const [name, setName] = useState(initialName);
  const [website, setWebsite] = useState("");
  const [industry, setIndustry] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(userId);
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Account name is required");
      return;
    }
    setSaving(true);
    try {
      const account = await createAccount({
        name,
        website: blankToNull(website),
        industry: blankToNull(industry),
        phone: blankToNull(phone),
        billing_address: blankToNull(address),
        owner_id: ownerId,
        source: blankToNull(source),
        notes: blankToNull(notes),
      });
      toast.success(`Created account "${account.name}"`);
      onCreated?.(account);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <CrmModal
      title="New Account"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form="new-account-form" disabled={saving} className={btnPrimary}>
            {saving ? "Creating…" : "Create Account"}
          </button>
        </>
      }
    >
      <form id="new-account-form" onSubmit={submit} className="space-y-4">
        <Field label="Account name" required>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Website">
          <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" className={inputClass} />
        </Field>
        <Field label="Industry">
          <input value={industry} onChange={(e) => setIndustry(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Phone">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Address">
          <input value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Account owner">
          <OwnerSelect value={ownerId} onChange={setOwnerId} />
        </Field>
        <Field label="Source">
          <input value={source} onChange={(e) => setSource(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Notes">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} />
        </Field>
        <p className="text-xs text-gray-400">
          Accounts are saved to your organization and can be picked when creating projects and proposals.
        </p>
      </form>
    </CrmModal>
  );
}
