"use client";

import { useState } from "react";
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
import NewContactModal from "@/components/crm/NewContactModal";
import NewOpportunityModal from "@/components/crm/NewOpportunityModal";
import {
  OverflowMenu,
  OwnerSelect,
  PageHeader,
  Pill,
  StatStrip,
  btnPrimary,
  btnSecondary,
  inlineSelectClass,
} from "@/components/crm/ui";
import { ACCOUNT_TYPES, contactDisplayName, formatDateTime, formatMoney, labelFor } from "@/lib/crm/constants";

export default function AccountDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accounts, contacts, opportunities, stageById, ownerName, updateAccount, deleteAccount } = useCrm();
  const [modal, setModal] = useState<null | "contact" | "opportunity">(null);

  const account = accounts.find((a) => a.id === id);
  if (!account) return <NotFound what="Account" backHref="/crm" />;

  const accountContacts = contacts.filter((c) => c.account_id === account.id);
  const accountOpps = opportunities.filter((o) => o.account_id === account.id);
  const openValue = accountOpps.filter((o) => o.status === "open").reduce((sum, o) => sum + o.amount, 0);
  const wonValue = accountOpps.filter((o) => o.status === "won").reduce((sum, o) => sum + o.amount, 0);

  const save = (patch: Parameters<typeof updateAccount>[1]) => updateAccount(account.id, patch);

  const remove = async () => {
    if (
      !window.confirm(
        `Delete "${account.name}"? Its contacts and opportunities are kept but will no longer be linked to an account.`
      )
    )
      return;
    try {
      await deleteAccount(account.id);
      toast.success("Account deleted");
      router.push("/crm");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "CRM", href: "/crm" }, { label: "Accounts", href: "/crm" }, { label: account.name }]}
        title={account.name}
        badges={
          <Pill tone={account.type === "customer" ? "green" : "gray"}>
            {labelFor(ACCOUNT_TYPES, account.type) || "Account"}
          </Pill>
        }
        subtitle={[account.industry, `Owner: ${ownerName(account.owner_id)}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <button type="button" onClick={() => setModal("contact")} className={btnSecondary}>
              <Plus size={14} /> Contact
            </button>
            <button type="button" onClick={() => setModal("opportunity")} className={btnPrimary}>
              <Plus size={14} /> Opportunity
            </button>
            <OverflowMenu items={[{ label: "Delete account", icon: Trash2, danger: true, onClick: () => void remove() }]} />
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Open pipeline", value: formatMoney(openValue) },
          { label: "Won", value: formatMoney(wonValue) },
          { label: "Opportunities", value: accountOpps.length },
          { label: "Contacts", value: accountContacts.length },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
        <DetailCard title="Account details">
          <DetailSection title="Overview">
            <EditableField label="Name" value={account.name} required onSave={(v) => save({ name: v ?? account.name })} />
            <EditableField
              label="Type"
              value={account.type}
              options={ACCOUNT_TYPES}
              onSave={(v) => save({ type: v ?? "prospect" })}
            />
            <EditableField label="Industry" value={account.industry} onSave={(v) => save({ industry: v })} />
            <EditableField label="Website" type="url" value={account.website} onSave={(v) => save({ website: v })} />
          </DetailSection>
          <DetailSection title="Contact">
            <EditableField label="Phone" type="tel" value={account.phone} onSave={(v) => save({ phone: v })} />
            <EditableField
              label="Billing address"
              type="textarea"
              value={account.billing_address}
              onSave={(v) => save({ billing_address: v })}
            />
            <EditableField
              label="Shipping address"
              type="textarea"
              value={account.shipping_address}
              onSave={(v) => save({ shipping_address: v })}
            />
          </DetailSection>
          <DetailSection title="Ownership">
            <DetailRow label="Owner">
              <OwnerSelect
                value={account.owner_id}
                onChange={(v) => void save({ owner_id: v }).catch((e: Error) => toast.error(e.message))}
                className={inlineSelectClass}
              />
            </DetailRow>
            <EditableField label="Source" value={account.source} onSave={(v) => save({ source: v })} />
            <DetailRow label="Created">
              <StaticValue>{formatDateTime(account.created_at)}</StaticValue>
            </DetailRow>
          </DetailSection>
          <DetailSection title="Notes">
            <EditableField label="Notes" type="textarea" value={account.notes} onSave={(v) => save({ notes: v })} />
          </DetailSection>
        </DetailCard>

        <div className="space-y-4 min-w-0">
          <RelatedCard
            title="Contacts"
            count={accountContacts.length}
            addLabel="Contact"
            onAdd={() => setModal("contact")}
            empty={{ title: "No contacts yet", description: "Add the people you work with at this account." }}
          >
            {accountContacts.map((c) => (
              <RelatedRow
                key={c.id}
                href={`/crm/contacts/${c.id}`}
                title={contactDisplayName(c)}
                subtitle={c.title}
                trailing={<span className="text-xs text-gray-500 truncate max-w-[200px]">{c.email || c.phone || ""}</span>}
              />
            ))}
          </RelatedCard>

          <RelatedCard
            title="Opportunities"
            count={accountOpps.length}
            addLabel="Opportunity"
            onAdd={() => setModal("opportunity")}
            empty={{ title: "No opportunities yet", description: "Create one to start tracking a deal for this account." }}
          >
            {accountOpps.map((o) => {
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

          <ActivityPanel filter={{ accountId: account.id }} context={{ accountId: account.id }} />
        </div>
      </div>

      {modal === "contact" && <NewContactModal defaultAccountId={account.id} onClose={() => setModal(null)} />}
      {modal === "opportunity" && (
        <NewOpportunityModal
          defaultAccountId={account.id}
          onClose={() => setModal(null)}
          onCreated={(o) => router.push(`/crm/opportunities/${o.id}`)}
        />
      )}
    </>
  );
}
