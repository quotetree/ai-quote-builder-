"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Mail, Phone, Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import {
  ActivityPanel,
  BackLink,
  DetailCard,
  DetailRow,
  EditableField,
  NotFound,
} from "@/components/crm/detail";
import NewOpportunityModal from "@/components/crm/NewOpportunityModal";
import { OwnerSelect, Pill, SearchSelect, btnDanger, btnSecondary } from "@/components/crm/ui";
import { CONTACT_ROLES, contactDisplayName, formatDateTime, formatMoney, labelFor } from "@/lib/crm/constants";

export default function ContactDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { contacts, accounts, opportunities, accountById, stageById, updateContact, deleteContact } = useCrm();
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);

  const contact = contacts.find((c) => c.id === id);
  const accountOptions = useMemo(() => accounts.map((a) => ({ value: a.id, label: a.name })), [accounts]);

  if (!contact) return <NotFound what="Contact" backHref="/crm" />;

  const displayName = contactDisplayName(contact);
  const account = accountById(contact.account_id);
  const contactOpps = opportunities.filter((o) => o.contact_id === contact.id);

  const save = (patch: Parameters<typeof updateContact>[1]) => updateContact(contact.id, patch);

  // Keep the combined "name" column in step with first / last name edits.
  const saveNamePart = (part: "first_name" | "last_name", value: string | null) => {
    const first = part === "first_name" ? value : contact.first_name;
    const last = part === "last_name" ? value : contact.last_name;
    const composed = [first, last].filter(Boolean).join(" ").trim();
    return save({ [part]: value, name: composed || contact.name });
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${displayName}"? Opportunities that list them are kept.`)) return;
    setBusy(true);
    try {
      await deleteContact(contact.id);
      toast.success("Contact deleted");
      router.push("/crm");
    } catch (err) {
      toast.error((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[1300px] mx-auto">
      <BackLink href="/crm" label="Contacts" />

      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-gray-900 break-words">{displayName}</h1>
            {contact.role && <Pill tone="blue">{labelFor(CONTACT_ROLES, contact.role)}</Pill>}
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {[contact.title, account?.name].filter(Boolean).join(" · ") || "No title or account"}
          </p>
          <div className="flex flex-wrap gap-4 mt-2 text-sm">
            {contact.email && (
              <a href={`mailto:${contact.email}`} className="flex items-center gap-1.5 text-green-700 hover:underline">
                <Mail size={14} /> {contact.email}
              </a>
            )}
            {(contact.phone || contact.mobile) && (
              <a href={`tel:${contact.phone || contact.mobile}`} className="flex items-center gap-1.5 text-green-700 hover:underline">
                <Phone size={14} /> {contact.phone || contact.mobile}
              </a>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setModal(true)} className={btnSecondary}>
            <Plus size={15} /> New Opportunity
          </button>
          <button type="button" onClick={() => void remove()} disabled={busy} className={btnDanger}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-5 items-start">
        <DetailCard title="Contact details">
          <EditableField
            label="First name"
            value={contact.first_name}
            onSave={(v) => saveNamePart("first_name", v)}
          />
          <EditableField label="Last name" value={contact.last_name} onSave={(v) => saveNamePart("last_name", v)} />
          <EditableField label="Title" value={contact.title} onSave={(v) => save({ title: v })} />
          <DetailRow label="Account">
            <SearchSelect
              value={contact.account_id}
              options={accountOptions}
              emptyLabel="No account"
              onChange={(v) => void save({ account_id: v }).catch((e: Error) => toast.error(e.message))}
            />
          </DetailRow>
          <EditableField label="Email" type="email" value={contact.email} onSave={(v) => save({ email: v })} />
          <EditableField label="Phone" type="tel" value={contact.phone} onSave={(v) => save({ phone: v })} />
          <EditableField label="Mobile" type="tel" value={contact.mobile} onSave={(v) => save({ mobile: v })} />
          <EditableField
            label="Role"
            value={contact.role}
            options={CONTACT_ROLES}
            onSave={(v) => save({ role: v })}
          />
          <EditableField label="Department" value={contact.department} onSave={(v) => save({ department: v })} />
          <DetailRow label="Owner">
            <OwnerSelect
              value={contact.owner_id}
              onChange={(v) => void save({ owner_id: v }).catch((e: Error) => toast.error(e.message))}
              className="w-full px-2 py-1.5 -ml-2 text-sm text-gray-900 bg-transparent rounded-md border border-transparent hover:border-gray-300 focus:border-green-600 focus:outline-none focus:bg-white"
            />
          </DetailRow>
          <EditableField label="Source" value={contact.source} onSave={(v) => save({ source: v })} />
          <EditableField label="Notes" type="textarea" value={contact.notes} onSave={(v) => save({ notes: v })} />
          <DetailRow label="Created">
            <p className="px-2 py-1.5 -ml-2 text-sm text-gray-500">{formatDateTime(contact.created_at)}</p>
          </DetailRow>
        </DetailCard>

        <div className="space-y-5">
          <DetailCard
            title={`Opportunities (${contactOpps.length})`}
            action={
              <button type="button" onClick={() => setModal(true)} className="text-xs font-medium text-green-700 hover:underline">
                + Add
              </button>
            }
          >
            {contactOpps.length === 0 ? (
              <p className="text-sm text-gray-400 py-3">No opportunities with this contact yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {contactOpps.map((o) => {
                  const stage = stageById(o.stage_id);
                  return (
                    <li key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                      <Link href={`/crm/opportunities/${o.id}`} className="text-sm font-medium text-gray-900 hover:underline">
                        {o.name}
                      </Link>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        {stage && <Pill tone={stage.kind === "won" ? "green" : stage.kind === "lost" ? "red" : "gray"}>{stage.name}</Pill>}
                        <span className="text-sm font-medium text-gray-900">{formatMoney(o.amount)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </DetailCard>

          <ActivityPanel
            filter={{ contactId: contact.id }}
            context={{ contactId: contact.id, accountId: contact.account_id }}
          />
        </div>
      </div>

      {modal && (
        <NewOpportunityModal
          defaultAccountId={contact.account_id}
          defaultContactId={contact.id}
          onClose={() => setModal(false)}
          onCreated={(o) => router.push(`/crm/opportunities/${o.id}`)}
        />
      )}
    </div>
  );
}
