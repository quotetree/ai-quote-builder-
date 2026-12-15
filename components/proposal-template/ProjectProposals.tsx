"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Eye, FileText, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { downloadProposal } from "@/lib/proposal/downloadProposal";
import { matchesProposal, projectProposals, type ProjectQuote, type ProposalQuote } from "@/lib/proposal/projectProposals";
import ProposalTemplateModal, { type ProposalAutoSaveStatus } from "./ProposalTemplateModal";

type Selection = { quoteId: string; preview?: boolean };
const action = "inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-40";

export default function ProjectProposals({ projectId, projectName, userId }: {
  projectId: string;
  projectName: string;
  userId: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [quotes, setQuotes] = useState<ProjectQuote[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [save, setSave] = useState<ProposalAutoSaveStatus>({ saving: false, saved: true });
  const drive = `/projects/${projectId}`;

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
    // Fetch metadata only. Load pages and recipients only for the open document.
    async function load() {
      const { data, error } = await supabase.from("quotes")
        .select("id, quote_number, quote_name, quote_proposals(id, updated_at, proposal_signatures(status))")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) {
        setFailed(true);
        return;
      }
      setQuotes(data.map((row) => {
        // PostgREST can expose a unique reverse relationship as a singleton or array.
        const p = Array.isArray(row.quote_proposals) ? row.quote_proposals[0] : row.quote_proposals;
        const signature = Array.isArray(p?.proposal_signatures) ? p.proposal_signatures[0] : p?.proposal_signatures;
        return {
          id: row.id,
          quote_name: row.quote_name,
          quote_number: row.quote_number,
          proposal: p ? { id: p.id, updated_at: p.updated_at, status: signature?.status ?? "draft" } : null,
        };
      }));
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [projectId, revision, supabase]);

  const { saved, available, initial } = projectProposals(quotes ?? []);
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
      {failed ? <>Could not load proposals. <button className={action} onClick={showHome}>Retry</button></> : "Loading proposal…"}
    </div>
  );

  const results = saved.filter((q) => matchesProposal(q, search));
  return (
    <section className="flex h-[calc(100dvh-3.5rem)] min-w-0 flex-col bg-white md:h-screen">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          {canGoBack ? (
            <button className={action} disabled={!canLeave} onClick={showHome}>
              <ArrowLeft size={14} /> {saved.length > 1 ? "All proposals" : "Back"}
            </button>
          ) : (
            <Link className="truncate text-gray-500 hover:underline" href={drive}>{projectName}</Link>
          )}
          <span className="text-gray-300">/</span>
          <h1 className="font-medium text-gray-900">{list ? "Proposals" : "Proposal"}</h1>
          {current?.proposal && (
            <span className="shrink-0 text-xs text-gray-500" role="status">
              {save.saving ? "Saving…" : save.saved ? "Saved" : "Not saved"}
            </span>
          )}
        </div>
        {saved.length > 0 && (list || current?.proposal) && (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-green px-3 py-2 text-[13px] font-medium text-white hover:brightness-110 disabled:opacity-50"
            onClick={() => setChoosing(true)}
            disabled={busy || !canLeave}
          >
            <Plus size={15} /> New Proposal
          </button>
        )}
      </header>
      {list ? (
        <div className="flex-1 overflow-y-auto bg-gray-50 p-4 sm:p-6">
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
            {!current ? (
              <span>Draft in this tab. <Link className="font-medium text-brand-green underline" href={drive}>Create a quote in Drive</Link> to save or send it.</span>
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
              projectId={projectId}
              quoteId={current?.id}
              quoteName={current?.quote_name}
              quoteNumber={current?.quote_number}
              initialPreview={selected?.preview}
              draftKey={`proposal-draft:${userId}:${projectId}`}
              startFromTemplate={!saved.length}
              onCreated={(id) => {
                if (!current) return;
                setSelected({ quoteId: current.id });
                setQuotes((previous) => previous?.map((q) => q.id === current.id
                  ? { ...q, proposal: { id, status: "draft", updated_at: new Date().toISOString() } }
                  : q) ?? null);
              }}
              onAutoSaveStatusChange={setSave}
              onClose={showHome}
            />
          </div>
        </>
      )}
      {choosing && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 p-4" onClick={() => setChoosing(false)}>
          <div role="dialog" aria-modal="true" aria-label="New Proposal" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") setChoosing(false); }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">New Proposal</h2>
              <button autoFocus aria-label="Close" className={action} onClick={() => setChoosing(false)}><X size={16} /></button>
            </div>
            <p className="mb-3 text-sm text-gray-500">{available.length ? "Choose a quote for the new proposal." : "Each quote already has a proposal."}</p>
            <div className="max-h-[50vh] space-y-1 overflow-y-auto">
              {available.map((q) => (
                <button key={q.id} className="block w-full rounded-md border p-3 text-left text-sm hover:border-brand-green" onClick={() => open(q)}>
                  {q.quote_number} — {q.quote_name}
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
