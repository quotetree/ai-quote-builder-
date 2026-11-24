"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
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
import NewContactModal from "@/components/crm/NewContactModal";
import NewOpportunityModal from "@/components/crm/NewOpportunityModal";
import { OwnerSelect, Pill, btnDanger, btnSecondary } from "@/components/crm/ui";
import { ACCOUNT_TYPES, contactDisplayName, formatDateTime, formatMoney, labelFor } from "@/lib/crm/constants";

export default function AccountDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accounts, contacts, opportunities, stageById, ownerName, updateAccount, deleteAccount } = useCrm();
  const [modal, setModal] = useState<null | "contact" | "opportunity">(null);
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    try {
      await deleteAccount(account.id);
      toast.success("Account deleted");
      router.push("/crm");
    } catch (err) {
      toast.error((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[1300px] mx-auto">
      <BackLink href="/crm" label="Accounts" />

      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-gray-900 break-words">{account.name}</h1>
            <Pill tone={account.type === "customer" ? "green" : "gray"}>{labelFor(ACCOUNT_TYPES, account.type) || "Account"}</Pill>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {accountContacts.length} contact{accountContacts.length === 1 ? "" : "s"} · {accountOpps.length} opportunit
            {accountOpps.length === 1 ? "y" : "ies"} · {formatMoney(openValue)} open · {formatMoney(wonValue)} won
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setModal("contact")} className={btnSecondary}>
            <Plus size={15} /> New Contact
          </button>
          <button type="button" onClick={() => setModal("opportunity")} className={btnSecondary}>
            <Plus size={15} /> New Opportunity
          </button>
          <button type="button" onClick={() => void remove()} disabled={busy} className={btnDanger}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-5 items-start">
        <div className="space-y-5">
          <DetailCard title="Account details">
            <EditableField label="Name" value={account.name} required onSave={(v) => save({ name: v ?? account.name })} />
            <EditableField
              label="Type"
              value={account.type}
              options={ACCOUNT_TYPES}
              onSave={(v) => save({ type: v ?? "prospect" })}
            />
            <EditableField label="Website" type="url" value={account.website} onSave={(v) => save({ website: v })} />
            <EditableField label="Industry" value={account.industry} onSave={(v) => save({ industry: v })} />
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
            <DetailRow label="Owner">
              <OwnerSelect
                value={account.owner_id}
                onChange={(v) => void save({ owner_id: v }).catch((e: Error) => toast.error(e.message))}
                className="w-full px-2 py-1.5 -ml-2 text-sm text-gray-900 bg-transparent rounded-md border border-transparent hover:border-gray-300 focus:border-green-600 focus:outline-none focus:bg-white"
              />
            </DetailRow>
            <EditableField label="Source" value={account.source} onSave={(v) => save({ source: v })} />
            <EditableField label="Notes" type="textarea" value={account.notes} onSave={(v) => save({ notes: v })} />
            <DetailRow label="Created">
              <p className="px-2 py-1.5 -ml-2 text-sm text-gray-500">{formatDateTime(account.created_at)}</p>
            </DetailRow>
          </DetailCard>
        </div>

        <div className="space-y-5">
          <DetailCard
            title={`Contacts (${accountContacts.length})`}
            action={
              <button type="button" onClick={() => setModal("contact")} className="text-xs font-medium text-green-700 hover:underline">
                + Add
              </button>
            }
          >
            {accountContacts.length === 0 ? (
              <p className="text-sm text-gray-400 py-3">No contacts at this account yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {accountContacts.map((c) => (
                  <li key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/crm/contacts/${c.id}`} className="text-sm font-medium text-gray-900 hover:underline">
                        {contactDisplayName(c)}
                      </Link>
                      {c.title && <p className="text-xs text-gray-500 truncate">{c.title}</p>}
                    </div>
                    <span className="text-xs text-gray-400 truncate">{c.email || c.phone || ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </DetailCard>

          <DetailCard
            title={`Opportunities (${accountOpps.length})`}
            action={
              <button type="button" onClick={() => setModal("opportunity")} className="text-xs font-medium text-green-700 hover:underline">
                + Add
              </button>
            }
          >
            {accountOpps.length === 0 ? (
              <p className="text-sm text-gray-400 py-3">No opportunities for this account yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {accountOpps.map((o) => {
                  const stage = stageById(o.stage_id);
                  return (
                    <li key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/crm/opportunities/${o.id}`} className="text-sm font-medium text-gray-900 hover:underline">
                          {o.name}
                        </Link>
                        <p className="text-xs text-gray-500">{ownerName(o.owner_id)}</p>
                      </div>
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
    </div>
  );
}
