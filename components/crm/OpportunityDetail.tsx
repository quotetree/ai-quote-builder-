"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Check, ExternalLink, FolderPlus, Mail, Phone, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import ProjectRecords from "@/components/crm/ProjectRecords";
import { PROPOSAL_BUILDER_UI_ENABLED } from "@/lib/features/proposalBuilderUi";
import {
  ActivityPanel,
  DetailCard,
  DetailRow,
  DetailSection,
  EditableField,
  NotFound,
  StaticValue,
} from "@/components/crm/detail";
import {
  Avatar,
  EmptyState,
  OverflowMenu,
  OwnerSelect,
  PageHeader,
  Pill,
  SearchSelect,
  btnPrimary,
  btnSecondary,
  inlineSelectClass,
  surface,
  text,
} from "@/components/crm/ui";
import { contactDisplayName, formatDate, formatDateTime, formatMoney } from "@/lib/crm/constants";

function ProjectAddress({ projectId }: { projectId: string }) {
  const [address, setAddress] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const [supabase] = useState(() => createClient());

  useEffect(() => {
    let active = true;
    void supabase.from("projects").select("installation_address").eq("id", projectId).single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setFailed(true);
        else setAddress(data.installation_address ?? null);
      });
    return () => { active = false; };
  }, [projectId, supabase]);

  if (address === undefined) {
    return <DetailRow label="Installation Address">{failed ? "Address unavailable" : "Loading…"}</DetailRow>;
  }
  return (
    <EditableField
      label="Installation Address"
      type="textarea"
      value={address}
      onSave={async (value) => {
        const { error } = await supabase.from("projects").update({ installation_address: value })
          .eq("id", projectId).select("id").single();
        if (error) throw new Error("Could not save the installation address.");
        setAddress(value);
      }}
    />
  );
}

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

  if (!opp) return <NotFound what="Project" backHref="/crm" />;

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
      toast.success(nextStage.kind === "won" ? "Marked as won" : `Moved to ${nextStage.name}`);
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
    if (!window.confirm(`Delete "${opp.name}"? The linked quote folder (if any) is kept.`)) return;
    try {
      await deleteOpportunity(opp.id);
      toast.success("Project deleted");
      router.push("/crm");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const statusTone = opp.status === "won" ? "green" : opp.status === "lost" ? "red" : "blue";
  const sep = <span className="text-gray-300">·</span>;
  const records = (kind: "quotes" | "proposals") => opp.project_id ? (
    <ProjectRecords key={`${opp.project_id}:${kind}`} projectId={opp.project_id} kind={kind} />
  ) : (
    <EmptyState
      icon={FolderPlus}
      title="No quote folder yet"
      description="Create a quote folder to start quoting this project."
      action={
        <button type="button" onClick={() => void openProject()} disabled={busy} className={btnPrimary}>
          <FolderPlus size={14} /> Create quote folder
        </button>
      }
    />
  );

  return (
    <>
      <PageHeader
        title={opp.name}
        badges={<Pill tone={statusTone}>{opp.status === "open" ? "Open" : opp.status === "won" ? "Won" : "Lost"}</Pill>}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2">
            {account ? (
              <Link href={`/crm/accounts/${account.id}`} className="text-green-700 hover:underline">
                {account.name}
              </Link>
            ) : (
              <span className="text-gray-400">NA</span>
            )}
            {sep}
            <span className="text-gray-900 font-medium">{formatMoney(opp.amount)}</span>
            {opp.close_date && (
              <>
                {sep}
                <span>Closes {formatDate(opp.close_date)}</span>
              </>
            )}
            {sep}
            <span>Owner: {ownerName(opp.owner_id)}</span>
          </span>
        }
        actions={
          <>
            <button type="button" onClick={() => void openProject()} disabled={busy} className={btnSecondary}>
              {opp.project_id ? <ExternalLink size={14} /> : <FolderPlus size={14} />}
              {opp.project_id ? "Open quote folder" : "Create quote folder"}
            </button>
            <OverflowMenu
              items={[{ label: "Delete project", icon: Trash2, danger: true, onClick: () => void remove() }]}
            />
          </>
        }
      />

      {/* Stage path */}
      <div className={`${surface.card} px-3 py-2.5 mb-4 flex items-center gap-3`}>
        <div className="flex-1 flex overflow-x-auto" role="list" aria-label="Pipeline stage">
          {stages.map((s, i) => {
            const isCurrent = s.id === opp.stage_id;
            const isPast = stageIndex >= 0 && i < stageIndex;
            const color = isCurrent
              ? s.kind === "lost"
                ? "bg-red-600 text-white"
                : "bg-brand-green text-white"
              : isPast
                ? "bg-green-50 text-green-800 hover:bg-green-100"
                : "bg-gray-100 text-gray-500 hover:bg-gray-200";
            return (
              <button
                key={s.id}
                type="button"
                role="listitem"
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => void goToStage(s.id)}
                title={`Move to ${s.name}`}
                style={{
                  clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)",
                  marginLeft: i === 0 ? 0 : -6,
                }}
                className={`flex-1 min-w-[104px] h-7 pl-4 pr-3 text-xs font-medium whitespace-nowrap transition-colors ${color}`}
              >
                {isPast && <Check size={11} className="inline mr-1 -mt-0.5" />}
                {s.name}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void markComplete()}
          disabled={!nextStage}
          title={nextStage ? `Advance to ${nextStage.name}` : "This project is already closed"}
          className={`${btnPrimary} flex-shrink-0`}
        >
          <Check size={14} /> Mark stage complete
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
        {/* Left column */}
        <div className="space-y-4 min-w-0">
          <DetailCard key={opp.id} title="Project details">
            <DetailSection entity="opportunity" title="Deal" section="deal" record={opp} onSaveFields={(custom_fields) => updateOpportunity(opp.id, { custom_fields })}>
              <EditableField
                label="Name"
                value={opp.name}
                required
                onSave={(v) => updateOpportunity(opp.id, { name: v ?? opp.name })}
              />
              {opp.project_id ? (
                <ProjectAddress key={opp.project_id} projectId={opp.project_id} />
              ) : opp.installation_address !== undefined && (
                <EditableField
                  label="Installation Address"
                  type="textarea"
                  value={opp.installation_address ?? null}
                  onSave={(v) => updateOpportunity(opp.id, { installation_address: v })}
                />
              )}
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
            </DetailSection>
            <DetailSection entity="opportunity" title="Relationships" section="relationships" record={opp} onSaveFields={(custom_fields) => updateOpportunity(opp.id, { custom_fields })}>
              <DetailRow label="Account">
                <SearchSelect
                  inline
                  value={opp.account_id}
                  options={accountOptions}
                  emptyLabel="NA"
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
                  inline
                  value={opp.contact_id}
                  options={contactOptions}
                  emptyLabel="NA"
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
              <DetailRow label="Owner">
                <OwnerSelect
                  value={opp.owner_id}
                  onChange={(v) => void run(() => updateOpportunity(opp.id, { owner_id: v }))}
                  className={inlineSelectClass}
                />
              </DetailRow>
              <EditableField label="Source" value={opp.source} onSave={(v) => updateOpportunity(opp.id, { source: v })} />
              <DetailRow label="Created">
                <StaticValue>{formatDateTime(opp.created_at)}</StaticValue>
              </DetailRow>
            </DetailSection>
          </DetailCard>

          {contact && (
            <DetailCard title="Primary contact">
              <div className="py-3 flex items-start gap-3">
                <Avatar name={contactDisplayName(contact)} size={32} />
                <div className="min-w-0">
                  <Link
                    href={`/crm/contacts/${contact.id}`}
                    className="text-[13px] font-medium text-gray-900 hover:underline"
                  >
                    {contactDisplayName(contact)}
                  </Link>
                  {contact.title && <p className={text.label}>{contact.title}</p>}
                  <div className="mt-1.5 space-y-0.5 text-[13px]">
                    {contact.email && (
                      <a href={`mailto:${contact.email}`} className="flex items-center gap-1.5 text-green-700 hover:underline truncate">
                        <Mail size={12} className="flex-shrink-0" /> {contact.email}
                      </a>
                    )}
                    {(contact.phone || contact.mobile) && (
                      <a
                        href={`tel:${contact.phone || contact.mobile}`}
                        className="flex items-center gap-1.5 text-green-700 hover:underline"
                      >
                        <Phone size={12} className="flex-shrink-0" /> {contact.phone || contact.mobile}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </DetailCard>
          )}
        </div>

        {/* Right column */}
        <ActivityPanel
          filter={{ opportunityId: opp.id }}
          context={{ opportunityId: opp.id, accountId: opp.account_id, contactId: opp.contact_id }}
          quotes={records("quotes")}
          proposals={PROPOSAL_BUILDER_UI_ENABLED && records("proposals")}
        />
      </div>
    </>
  );
}
