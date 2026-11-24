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
import { CONTACT_ROLES, blankToNull } from "@/lib/crm/constants";
import type { CrmContact } from "@/types/crm";

export default function NewContactModal({
  onClose,
  onCreated,
  defaultAccountId = null,
}: {
  onClose: () => void;
  onCreated?: (contact: CrmContact) => void;
  defaultAccountId?: string | null;
}) {
  const { createContact, accounts, userId } = useCrm();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [accountId, setAccountId] = useState<string | null>(defaultAccountId);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("influencer");
  const [ownerId, setOwnerId] = useState<string | null>(userId);
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const accountOptions = useMemo(
    () => accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.industry ?? undefined })),
    [accounts]
  );

  const composedName = [firstName, lastName].filter((p) => p.trim()).join(" ").trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || composedName;
    if (!finalName) {
      toast.error("Enter a first and last name (or a full name)");
      return;
    }
    setSaving(true);
    try {
      const contact = await createContact({
        name: finalName,
        first_name: blankToNull(firstName),
        last_name: blankToNull(lastName),
        title: blankToNull(title),
        account_id: accountId,
        email: blankToNull(email),
        phone: blankToNull(phone),
        role: blankToNull(role),
        owner_id: ownerId,
        source: blankToNull(source),
        notes: blankToNull(notes),
      });
      toast.success(`Created contact "${contact.name}"`);
      onCreated?.(contact);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <CrmModal
      title="New Contact"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form="new-contact-form" disabled={saving} className={btnPrimary}>
            {saving ? "Creating…" : "Create Contact"}
          </button>
        </>
      }
    >
      <form id="new-contact-form" onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <input autoFocus value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Last name">
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Full name" hint="Optional — built from first and last name when left blank.">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={composedName}
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Title">
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value)} className={inputClass}>
              {CONTACT_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Account">
          <SearchSelect
            value={accountId}
            options={accountOptions}
            onChange={setAccountId}
            emptyLabel="No account yet"
            placeholder="Search accounts…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Phone">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Owner">
            <OwnerSelect value={ownerId} onChange={setOwnerId} />
          </Field>
          <Field label="Source">
            <input value={source} onChange={(e) => setSource(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputClass} />
        </Field>
      </form>
    </CrmModal>
  );
}
