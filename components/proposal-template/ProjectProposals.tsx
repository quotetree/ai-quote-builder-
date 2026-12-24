"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { ProjectSpreadsheet } from "@/types/database";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, Eye, FileText, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { downloadProposal } from "@/lib/proposal/downloadProposal";
import { loadProjectProposals, matchesProposal, projectProposals, type ProjectQuote, type ProposalQuote } from "@/lib/proposal/projectProposals";
import ProposalTemplateModal, { type ProposalAutoSaveStatus } from "./ProposalTemplateModal";

const SpreadsheetEditor = dynamic(() => import("@/components/SpreadsheetEditor"), {
  loading: () => <div className="p-6 text-sm">Opening spreadsheet…</div>,
});

type Selection = { quoteId: string; preview?: boolean };
const action = "inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-40";

export default function ProjectProposals({ projectId, userId }: {
  projectId: string;
  userId: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const params = useSearchParams();
  const router = useRouter();
  const [quotes, setQuotes] = useState<ProjectQuote[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [save, setSave] = useState<ProposalAutoSaveStatus>({ saving: false, saved: true });
  const drive = `/projects/${projectId}`;

  const [sheets, setSheets] = useState<ProjectSpreadsheet[]>([]);
  const [editingSheet, setEditingSheet] = useState<ProjectSpreadsheet | null>(null);

  async function chooseSource() {
    setBusy(true);
    try {
      const { data, error } = await supabase.from("project_spreadsheets")
        .select("*").eq("project_id", projectId).order("updated_at", { ascending: false });
      const linked = await supabase.from("quotes").select("spreadsheet_id").eq("project_id", projectId);
      if (error || linked.error) throw error || linked.error;
      const used = new Set(linked.data.map((q) => q.spreadsheet_id));
      setSheets(data.filter((sheet) => !used.has(sheet.id)));
      setChoosing(true);
    } catch {
      toast.error("Could not load spreadsheets. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function showHome() {
    setSelected(null);
    setChoosing(false);
    setSave({ saving: false, saved: true });
    setQuotes(null);
    setFailed(false);
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      const records = await loadProjectProposals(supabase, projectId);
      if (active) setQuotes(records);
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [projectId, revision, supabase, retry]);

  const linkedQuoteId = revision === 0 ? params.get("quoteId") : null;
  const { saved, available, initial } = projectProposals(quotes ?? [], linkedQuoteId);
  const current = selected ? quotes?.find((q) => q.id === selected.quoteId) : initial;
  const list = saved.length > 1 && !current;
  const canGoBack = !list && (saved.length > 1 || (saved.length === 1 && !current?.proposal));
  const canLeave = !save.saving && (save.saved || !current?.proposal);

  useEffect(() => {
    if (!canGoBack || !canLeave) return;
    window.addEventListener("projectSectionSelected", showHome);
    return () => window.removeEventListener("projectSectionSelected", showHome);
  }, [canGoBack, canLeave]);

  function open(quote: ProjectQuote, preview = false) {
    setChoosing(false);
    setSelected({ quoteId: quote.id, preview });
    setSave({ saving: false, saved: !!quote.proposal });
  }

  async function remove(quote: ProposalQuote) {
    if (!confirm(`Delete the proposal for “${quote.quote_name}”? The quote will stay in Drive.`)) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("quote_proposals").delete()
        .eq("id", quote.proposal.id).eq("quote_id", quote.id).select("id").single();
      if (error) throw error;
      toast.success("Proposal deleted");
      setSearch("");
      showHome();
    } catch {
      toast.error("Could not delete this proposal. Check your permissions and refresh.");
    } finally {
      setBusy(false);
    }
  }

  if (!quotes) return (
    <div className="flex items-center justify-center gap-3 p-12 text-sm text-gray-500">
      {failed ? <>Could not load proposals. <button className={action} onClick={() => {
        setFailed(false);
        setRetry((n) => n + 1);
      }}>Retry</button></> : "Loading proposal…"}
    </div>
  );
  if (linkedQuoteId && !initial) return (
    <div className="flex items-center justify-center gap-3 p-12 text-sm text-gray-500">
      This proposal is no longer available in this project.
      <button className={action} onClick={showHome}>Open project proposals</button>
    </div>
  );

  const results = saved.filter((q) => matchesProposal(q, search));
  const newProposal = (compact = false) => (
    <button
      type="button"
      aria-label="New Proposal"
      title="New Proposal"
      className={`flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#2d4a2d] text-sm font-semibold text-white transition-colors hover:bg-[#243d24] disabled:cursor-not-allowed disabled:opacity-50 ${compact ? "w-24" : "px-3.5"}`}
      onClick={chooseSource}
      disabled={busy || !canLeave}
    >
      <Plus size={15} /> {compact ? "Proposal" : "New Proposal"}
    </button>
  );
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
      {list ? (
        <div className="flex-1 overflow-y-auto bg-gray-50 p-4 sm:p-6">
          <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Proposals</h1>
            {newProposal()}
          </header>
          <label className="mb-4 flex max-w-md items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-gray-500 focus-within:border-brand-green">
            <Search size={16} />
            <input type="search" aria-label="Search proposals" className="w-full outline-none" value={search}
              placeholder="Search by quote name, number, or status" onChange={(event) => setSearch(event.target.value)} />
          </label>
          <ul className="divide-y overflow-hidden rounded-xl border bg-white">
            {results.map((quote) => {
              const { status, updated_at } = quote.proposal;
              const locked = ["sent", "viewed", "completed"].includes(status);
              return (
                <li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <button className="flex min-w-0 basis-48 grow items-center gap-3 text-left" onClick={() => open(quote)}>
                    <FileText size={18} className="shrink-0 text-brand-green" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{quote.quote_name}</p>
                      <p className="text-xs text-gray-500">{quote.quote_number} · Updated {new Date(updated_at).toLocaleDateString()}</p>
                    </div>
                  </button>
                  <span className="rounded-full bg-gray-100 px-2 py-1 text-xs capitalize text-gray-600">{status}</span>
                  <div className="flex flex-wrap items-center">
                    <button className={action} onClick={() => open(quote)}><Pencil size={14} />{locked ? "Open" : "Edit"}</button>
                    <button className={action} onClick={() => open(quote, true)}><Eye size={14} />Preview</button>
                    <button className={action} disabled={busy} onClick={async () => {
                      setBusy(true);
                      try { await downloadProposal(quote.id, quote.quote_name, status === "completed"); }
                      finally { setBusy(false); }
                    }}><Download size={14} />Download</button>
                    <button className={`${action} text-red-600`} disabled={busy || locked} onClick={() => remove(quote)}
                      title={locked ? "Sent and signed proposals cannot be deleted" : "Delete proposal"}
                      aria-label={`Delete proposal for ${quote.quote_name}`}><Trash2 size={14} /></button>
                  </div>
                </li>
              );
            })}
            {!results.length && <li className="p-8 text-center text-sm text-gray-500">No matching proposals.</li>}
          </ul>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b bg-gray-50 px-4 py-2 text-[13px] text-gray-600">
            {canGoBack && (
              <button className="inline-flex items-center gap-1.5 font-medium hover:text-gray-900 disabled:opacity-50" disabled={!canLeave} onClick={showHome}>
                <ArrowLeft size={14} /> {saved.length > 1 ? "All proposals" : "Back"}
              </button>
            )}
            {current?.proposal && (
              <span className="order-last ml-auto text-xs text-gray-500" role="status">
                {save.saving ? "Saving…" : save.saved ? "Saved" : "Not saved"}
              </span>
            )}
            {saved.length > 1 ? null : !current ? (
              <span>Add recipients and edit your draft here. Choose New Proposal to attach a quote before saving or sending.</span>
            ) : saved.length === 0 && available.length > 1 ? (
              <label className="flex min-w-0 items-center gap-2">
                Quote
                <select
                  className="min-w-0 max-w-md rounded-md border bg-white px-2 py-1"
                  value={current.id}
                  disabled={save.saving}
                  onChange={(event) => setSelected({ quoteId: event.target.value })}
                >
                  {available.map((q) => <option key={q.id} value={q.id}>{q.quote_number} — {q.quote_name}</option>)}
                </select>
              </label>
            ) : <span className="truncate">{current.quote_number} — {current.quote_name}</span>}
            {current && !current.proposal && !saved.length && <span className="text-xs text-gray-500">{save.saving ? "Saving…" : "Draft · Save Proposal to link this quote"}</span>}
          </div>
          <div className="min-h-0 flex-1">
            <ProposalTemplateModal
              key={current?.id ?? "draft"}
              inline isOpen
              projectAction={current && !current.proposal ? null : newProposal(!!current?.proposal)}
              projectId={projectId}
              quoteId={current?.id}
              quoteName={current?.quote_name}
              quoteNumber={current?.quote_number}
              initialPreview={selected?.preview}
              draftKey={`proposal-draft:${userId}:${projectId}`}
              onChooseQuote={!current ? chooseSource : undefined}
              startFromTemplate={!saved.length}
              onCreated={(id) => {
                if (!current) return;
                setSelected({ quoteId: current.id });
                setQuotes((previous) => previous?.map((q) => q.id === current.id
                  ? { ...q, proposal: { id, status: "draft", updated_at: new Date().toISOString() } }
                  : q) ?? null);
              }}
              onAutoSaveStatusChange={setSave}
              onClose={saved.length ? showHome : () => router.push(drive)}
            />
          </div>
        </>
      )}
      {editingSheet && (
        <div className="fixed inset-0 z-[160] bg-white">
          <SpreadsheetEditor spreadsheet={editingSheet} onClose={() => setEditingSheet(null)}
            onQuoteSubmitted={(quoteId) => {
              showHome();
              setSelected({ quoteId });
            }} />
        </div>
      )}
      {choosing && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 p-4" onClick={() => setChoosing(false)}>
          <div role="dialog" aria-modal="true" aria-label="New Proposal" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") setChoosing(false); }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">New Proposal</h2>
              <button autoFocus aria-label="Close" className={action} onClick={() => setChoosing(false)}><X size={16} /></button>
            </div>
            <p className="mb-3 text-sm text-gray-500">{available.length ? "Choose a quote for the new proposal." : "Submit a spreadsheet to create a quote for this proposal."}</p>
            <div className="max-h-[50vh] space-y-1 overflow-y-auto">
              {available.map((q) => (
                <button key={q.id} className="block w-full rounded-md border p-3 text-left text-sm hover:border-brand-green" onClick={() => open(q)}>
                  {q.quote_number} — {q.quote_name}
                </button>
              ))}
              {sheets.length > 0 && <h3 className="pt-3 pb-1 text-xs font-medium text-gray-500">Project spreadsheets</h3>}
              {sheets.map((sheet) => (
                <button key={sheet.id} className="flex w-full items-center justify-between gap-3 rounded-md border p-3 text-left text-sm hover:border-brand-green"
                  onClick={() => { setChoosing(false); setEditingSheet(sheet); }}>
                  <span className="truncate">{sheet.title}</span>
                  <span className="shrink-0 text-xs font-medium text-brand-green">Review spreadsheet →</span>
                </button>
              ))}
            </div>
            <Link href={drive} className="mt-4 inline-block text-sm font-medium text-brand-green hover:underline">Create a quote in Drive</Link>
          </div>
        </div>
      )}
    </section>
  );
}
