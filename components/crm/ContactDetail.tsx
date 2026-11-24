"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import {
  ActivityPanel,
  DetailCard,
  DetailRow,
  DetailSection,
  EditableField,
  NotFound,
  RelatedCard,
  RelatedRow,
  StaticValue,
} from "@/components/crm/detail";
import NewOpportunityModal from "@/components/crm/NewOpportunityModal";
import {
  OverflowMenu,
  OwnerSelect,
  PageHeader,
  Pill,
  SearchSelect,
  btnPrimary,
  inlineSelectClass,
} from "@/components/crm/ui";
import { CONTACT_ROLES, contactDisplayName, formatDateTime, formatMoney, labelFor } from "@/lib/crm/constants";

export default function ContactDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { contacts, accounts, opportunities, accountById, stageById, ownerName, updateContact, deleteContact } =
    useCrm();
  const [modal, setModal] = useState(false);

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
    try {
      await deleteContact(contact.id);
      toast.success("Contact deleted");
      router.push("/crm");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const link = "text-green-700 hover:underline";
  const subtitle = (
    <span className="flex flex-wrap items-center gap-x-2">
      {contact.title && <span>{contact.title}</span>}
      {account && (
        <>
          {contact.title && <span className="text-gray-300">·</span>}
          <Link href={`/crm/accounts/${account.id}`} className={link}>
            {account.name}
          </Link>
        </>
      )}
      {contact.email && (
        <>
          <span className="text-gray-300">·</span>
          <a href={`mailto:${contact.email}`} className={link}>
            {contact.email}
          </a>
        </>
      )}
      {(contact.phone || contact.mobile) && (
        <>
          <span className="text-gray-300">·</span>
          <a href={`tel:${contact.phone || contact.mobile}`} className={link}>
            {contact.phone || contact.mobile}
          </a>
        </>
      )}
    </span>
  );

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "CRM", href: "/crm" }, { label: "Contacts", href: "/crm" }, { label: displayName }]}
        title={displayName}
        badges={contact.role ? <Pill tone="blue">{labelFor(CONTACT_ROLES, contact.role)}</Pill> : undefined}
        subtitle={subtitle}
        actions={
          <>
            <button type="button" onClick={() => setModal(true)} className={btnPrimary}>
              <Plus size={14} /> Opportunity
            </button>
            <OverflowMenu items={[{ label: "Delete contact", icon: Trash2, danger: true, onClick: () => void remove() }]} />
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
        <DetailCard title="Contact details">
          <DetailSection title="Person">
            <EditableField label="First name" value={contact.first_name} onSave={(v) => saveNamePart("first_name", v)} />
            <EditableField label="Last name" value={contact.last_name} onSave={(v) => saveNamePart("last_name", v)} />
            <EditableField label="Title" value={contact.title} onSave={(v) => save({ title: v })} />
            <EditableField label="Role" value={contact.role} options={CONTACT_ROLES} onSave={(v) => save({ role: v })} />
            <EditableField label="Department" value={contact.department} onSave={(v) => save({ department: v })} />
          </DetailSection>
          <DetailSection title="Contact info">
            <EditableField label="Email" type="email" value={contact.email} onSave={(v) => save({ email: v })} />
            <EditableField label="Phone" type="tel" value={contact.phone} onSave={(v) => save({ phone: v })} />
            <EditableField label="Mobile" type="tel" value={contact.mobile} onSave={(v) => save({ mobile: v })} />
          </DetailSection>
          <DetailSection title="Account & ownership">
            <DetailRow label="Account">
              <SearchSelect
                inline
                value={contact.account_id}
                options={accountOptions}
                emptyLabel="No account"
                onChange={(v) => void save({ account_id: v }).catch((e: Error) => toast.error(e.message))}
              />
            </DetailRow>
            <DetailRow label="Owner">
              <OwnerSelect
                value={contact.owner_id}
                onChange={(v) => void save({ owner_id: v }).catch((e: Error) => toast.error(e.message))}
                className={inlineSelectClass}
              />
            </DetailRow>
            <EditableField label="Source" value={contact.source} onSave={(v) => save({ source: v })} />
            <DetailRow label="Created">
              <StaticValue>{formatDateTime(contact.created_at)}</StaticValue>
            </DetailRow>
          </DetailSection>
          <DetailSection title="Notes">
            <EditableField label="Notes" type="textarea" value={contact.notes} onSave={(v) => save({ notes: v })} />
          </DetailSection>
        </DetailCard>

        <div className="space-y-4 min-w-0">
          <RelatedCard
            title="Opportunities"
            count={contactOpps.length}
            addLabel="Opportunity"
            onAdd={() => setModal(true)}
            empty={{ title: "No opportunities yet", description: "Deals that list this person as the primary contact appear here." }}
          >
            {contactOpps.map((o) => {
              const stage = stageById(o.stage_id);
              return (
                <RelatedRow
                  key={o.id}
                  href={`/crm/opportunities/${o.id}`}
                  title={o.name}
                  subtitle={ownerName(o.owner_id)}
                  trailing={
                    <>
                      {stage && (
                        <Pill tone={stage.kind === "won" ? "green" : stage.kind === "lost" ? "red" : "gray"}>
                          {stage.name}
                        </Pill>
                      )}
                      <span className="w-20 text-right font-medium text-gray-900 tabular-nums">{formatMoney(o.amount)}</span>
                    </>
                  }
                />
              );
            })}
          </RelatedCard>

          <ActivityPanel filter={{ contactId: contact.id }} context={{ contactId: contact.id, accountId: contact.account_id }} />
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
    </>
  );
}
