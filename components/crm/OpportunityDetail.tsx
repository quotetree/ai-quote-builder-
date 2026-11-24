"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, FolderPlus, Mail, Phone, Trash2 } from "lucide-react";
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
import { OwnerSelect, Pill, SearchSelect, btnDanger, btnPrimary, btnSecondary } from "@/components/crm/ui";
import { contactDisplayName, formatDate, formatDateTime, formatMoney } from "@/lib/crm/constants";

export default function OpportunityDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const {
    opportunities,
    stages,
    accounts,
    contacts,
    accountById,
    contactById,
    stageById,
    ownerName,
    updateOpportunity,
    deleteOpportunity,
    ensureOpportunityProject,
  } = useCrm();

  const [busy, setBusy] = useState(false);
  const opp = opportunities.find((o) => o.id === id);

  const accountOptions = useMemo(() => accounts.map((a) => ({ value: a.id, label: a.name })), [accounts]);
  const contactOptions = useMemo(() => {
    const pool = opp?.account_id ? contacts.filter((c) => c.account_id === opp.account_id) : contacts;
    return pool.map((c) => ({ value: c.id, label: contactDisplayName(c), sublabel: c.title ?? undefined }));
  }, [contacts, opp?.account_id]);

  if (!opp) return <NotFound what="Opportunity" backHref="/crm" />;

  const stage = stageById(opp.stage_id);
  const stageIndex = stages.findIndex((s) => s.id === opp.stage_id);
  const nextStage = stageIndex >= 0 && stage?.kind === "open" ? stages[stageIndex + 1] : undefined;
  const account = accountById(opp.account_id);
  const contact = contactById(opp.contact_id);

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const goToStage = (stageId: string) =>
    run(async () => {
      if (stageId === opp.stage_id) return;
      await updateOpportunity(opp.id, { stage_id: stageId });
    });

  const markComplete = () =>
    run(async () => {
      if (!nextStage) return;
      await updateOpportunity(opp.id, { stage_id: nextStage.id });
      toast.success(nextStage.kind === "won" ? "Marked as won 🎉" : `Moved to ${nextStage.name}`);
    });

  const openProject = async () => {
    setBusy(true);
    try {
      const projectId = await ensureOpportunityProject(opp.id);
      if (projectId) router.push(`/projects/${projectId}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${opp.name}"? The linked project folder (if any) is kept.`)) return;
    setBusy(true);
    try {
      await deleteOpportunity(opp.id);
      toast.success("Opportunity deleted");
      router.push("/crm");
    } catch (err) {
      toast.error((err as Error).message);
      setBusy(false);
    }
  };

  const statusTone = opp.status === "won" ? "green" : opp.status === "lost" ? "red" : "blue";

  return (
    <div className="max-w-[1300px] mx-auto">
      <BackLink href="/crm" label="Opportunities" />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-gray-900 break-words">{opp.name}</h1>
            <Pill tone={statusTone}>{opp.status === "open" ? "Open" : opp.status === "won" ? "Won" : "Lost"}</Pill>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {account ? (
              <Link href={`/crm/accounts/${account.id}`} className="hover:underline">
                {account.name}
              </Link>
            ) : (
              "No account"
            )}
            {" · "}
            {formatMoney(opp.amount)}
            {" · "}Owner: {ownerName(opp.owner_id)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void openProject()} disabled={busy} className={btnSecondary}>
            {opp.project_id ? <ExternalLink size={15} /> : <FolderPlus size={15} />}
            {opp.project_id ? "Open project" : "Create project folder"}
          </button>
          <button type="button" onClick={() => void remove()} disabled={busy} className={btnDanger}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>

      {/* Stage path */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 mb-5">
        <div className="flex items-center gap-3">
          <div className="flex-1 flex overflow-x-auto" role="list">
            {stages.map((s, i) => {
              const isCurrent = s.id === opp.stage_id;
              const isPast = stageIndex >= 0 && i < stageIndex;
              const color = isCurrent
                ? s.kind === "lost"
                  ? "bg-red-500 text-white"
                  : "bg-green-700 text-white"
                : isPast
                  ? "bg-green-100 text-green-800 hover:bg-green-200"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200";
              return (
                <button
                  key={s.id}
                  type="button"
                  role="listitem"
                  onClick={() => void goToStage(s.id)}
                  title={`Move to ${s.name}`}
                  style={{
                    clipPath: "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%)",
                    marginLeft: i === 0 ? 0 : -8,
                  }}
                  className={`flex-1 min-w-[120px] py-2.5 pl-5 pr-4 text-xs font-semibold whitespace-nowrap transition-colors ${color}`}
                >
                  {isPast && <CheckCircle2 size={12} className="inline mr-1 -mt-0.5" />}
                  {s.name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void markComplete()}
            disabled={!nextStage}
            title={nextStage ? `Advance to ${nextStage.name}` : "This opportunity is already closed"}
            className={`${btnPrimary} flex-shrink-0`}
          >
            <CheckCircle2 size={15} /> Mark Stage as Complete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-5 items-start">
        {/* Left column */}
        <div className="space-y-5">
          <DetailCard title="Details">
            <EditableField
              label="Name"
              value={opp.name}
              required
              onSave={(v) => updateOpportunity(opp.id, { name: v ?? opp.name })}
            />
            <DetailRow label="Account">
              <SearchSelect
                value={opp.account_id}
                options={accountOptions}
                emptyLabel="No account"
                onChange={(v) =>
                  void run(async () => {
                    const current = contactById(opp.contact_id);
                    const dropContact = v && current?.account_id && current.account_id !== v;
                    await updateOpportunity(opp.id, { account_id: v, ...(dropContact ? { contact_id: null } : {}) });
                  })
                }
              />
            </DetailRow>
            <DetailRow label="Primary contact">
              <SearchSelect
                value={opp.contact_id}
                options={contactOptions}
                emptyLabel="No contact"
                onChange={(v) =>
                  void run(async () => {
                    const picked = contactById(v);
                    await updateOpportunity(opp.id, {
                      contact_id: v,
                      ...(picked?.account_id && !opp.account_id ? { account_id: picked.account_id } : {}),
                    });
                  })
                }
              />
            </DetailRow>
            <EditableField
              label="Amount"
              type="number"
              value={String(opp.amount)}
              display={formatMoney(opp.amount)}
              onSave={async (v) => {
                const n = Number(v ?? 0);
                if (Number.isNaN(n) || n < 0) throw new Error("Enter a valid amount");
                await updateOpportunity(opp.id, { amount: n });
              }}
            />
            <EditableField
              label="Close date"
              type="date"
              value={opp.close_date}
              display={opp.close_date ? formatDate(opp.close_date) : undefined}
              onSave={(v) => updateOpportunity(opp.id, { close_date: v })}
            />
            <EditableField
              label="Win probability"
              type="number"
              value={opp.probability === null ? null : String(opp.probability)}
              display={opp.probability === null ? undefined : `${opp.probability}%`}
              onSave={async (v) => {
                const n = v === null ? null : Math.min(100, Math.max(0, Number(v)));
                if (n !== null && Number.isNaN(n)) throw new Error("Enter a number from 0 to 100");
                await updateOpportunity(opp.id, { probability: n });
              }}
            />
            <DetailRow label="Owner">
              <OwnerSelect
                value={opp.owner_id}
                onChange={(v) => void run(() => updateOpportunity(opp.id, { owner_id: v }))}
                className="w-full px-2 py-1.5 -ml-2 text-sm text-gray-900 bg-transparent rounded-md border border-transparent hover:border-gray-300 focus:border-green-600 focus:outline-none focus:bg-white"
              />
            </DetailRow>
            <EditableField label="Source" value={opp.source} onSave={(v) => updateOpportunity(opp.id, { source: v })} />
            <EditableField
              label="Notes"
              type="textarea"
              value={opp.notes}
              onSave={(v) => updateOpportunity(opp.id, { notes: v })}
            />
            <DetailRow label="Created">
              <p className="px-2 py-1.5 -ml-2 text-sm text-gray-500">{formatDateTime(opp.created_at)}</p>
            </DetailRow>
          </DetailCard>

          {contact && (
            <DetailCard title="Primary contact">
              <div className="py-2">
                <Link href={`/crm/contacts/${contact.id}`} className="text-sm font-medium text-gray-900 hover:underline">
                  {contactDisplayName(contact)}
                </Link>
                {contact.title && <p className="text-xs text-gray-500">{contact.title}</p>}
                <div className="mt-2 space-y-1 text-sm">
                  {contact.email && (
                    <a href={`mailto:${contact.email}`} className="flex items-center gap-2 text-green-700 hover:underline">
                      <Mail size={14} /> {contact.email}
                    </a>
                  )}
                  {(contact.phone || contact.mobile) && (
                    <a
                      href={`tel:${contact.phone || contact.mobile}`}
                      className="flex items-center gap-2 text-green-700 hover:underline"
                    >
                      <Phone size={14} /> {contact.phone || contact.mobile}
                    </a>
                  )}
                </div>
              </div>
            </DetailCard>
          )}
        </div>

        {/* Right column */}
        <ActivityPanel
          filter={{ opportunityId: opp.id }}
          context={{ opportunityId: opp.id, accountId: opp.account_id, contactId: opp.contact_id }}
          documents={
            <div className="p-6 text-center">
              {opp.project_id ? (
                <>
                  <p className="text-sm text-gray-700 mb-3">Quotes and the proposal for this deal live in its project folder.</p>
                  <button type="button" onClick={() => void openProject()} className={btnPrimary}>
                    <ExternalLink size={15} /> Open project
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm text-gray-700 mb-3">
                    This opportunity doesn&apos;t have a project folder yet. Create one to start quoting.
                  </p>
                  <button type="button" onClick={() => void openProject()} disabled={busy} className={btnPrimary}>
                    <FolderPlus size={15} /> Create project folder
                  </button>
                </>
              )}
            </div>
          }
        />
      </div>
    </div>
  );
}
