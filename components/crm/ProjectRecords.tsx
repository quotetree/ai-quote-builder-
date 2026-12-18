"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronRight, ExternalLink, FileText } from "lucide-react";
import { formatDate } from "@/lib/crm/constants";
import { loadProjectProposals, projectProposals } from "@/lib/proposal/projectProposals";
import { createClient } from "@/lib/supabase/client";
import RecordPdfPreview from "./RecordPdfPreview";
import { EmptyState, Pill, btnPrimary, btnSecondary, text } from "./ui";

type Props = { projectId: string; kind: "quotes" | "proposals" };
type RecordRow = {
  id: string;
  quote_name: string;
  quote_number: string;
  status: string;
  date: string;
  amount?: number;
};

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

async function loadRecords(projectId: string, kind: Props["kind"]): Promise<RecordRow[]> {
  const client = createClient();
  if (kind === "proposals") {
    const { saved } = projectProposals(await loadProjectProposals(client, projectId));
    return saved.map(({ id, quote_name, quote_number, proposal }) => ({
      id, quote_name, quote_number, status: proposal.status, date: proposal.updated_at,
    }));
  }

  const { data, error } = await client.from("quotes")
    .select("id, quote_name, quote_number, status, total_price, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((quote) => ({ ...quote, date: quote.created_at, amount: quote.total_price }));
}

function statusTone(status: string) {
  if (["approved", "completed"].includes(status)) return "green";
  if (["declined", "failed", "expired"].includes(status)) return "red";
  if (status === "for_approval") return "amber";
  return status === "draft" ? "gray" : "blue";
}

export default function ProjectRecords({ projectId, kind }: Props) {
  const [rows, setRows] = useState<RecordRow[] | null>(null);
  const [preview, setPreview] = useState<RecordRow | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const quotes = kind === "quotes";
  const drive = `/projects/${projectId}`;
  const section = quotes ? `${drive}?tab=log` : `${drive}/proposal`;

  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      try {
        const records = await loadRecords(projectId, kind);
        if (current !== request) return;
        setRows(records);
        setFailed(false);
      } catch {
        if (current === request) setFailed(true);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
    };
  }, [projectId, kind, retry]);

  if (failed) return (
    <EmptyState
      title={`Could not load ${kind}`}
      action={<button type="button" className={btnSecondary} onClick={() => {
        setFailed(false);
        setRetry((n) => n + 1);
      }}>Retry</button>}
    />
  );
  if (!rows) return <p role="status" className={`${text.secondary} py-10 text-center`}>Loading {kind}…</p>;
  if (!rows.length) return (
    <EmptyState
      icon={ExternalLink}
      title={`No ${kind} yet`}
      description={quotes
        ? "Open Drive to build quotes for this project."
        : "Open the proposal builder to create a proposal for this project."}
      action={
        <Link href={quotes ? drive : section} className={btnPrimary}>
          <ExternalLink size={14} /> {quotes ? "Open in Drive" : "Open proposal builder"}
        </Link>
      }
    />
  );

  return (
    <div className="px-4">
      <div className="flex items-center justify-between border-b border-gray-100 py-3">
        <span className={text.sectionTitle}>{quotes ? "Quotes" : "Proposals"} ({rows.length})</span>
        <Link href={section} className="inline-flex items-center gap-0.5 text-xs font-medium text-brand-green hover:underline">
          {quotes ? "Open quote log" : "Open proposals"} <ArrowUpRight size={13} />
        </Link>
      </div>
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setPreview(row)}
              className="group flex w-full items-center gap-2 rounded-md py-4 text-left hover:bg-gray-50 focus-visible:outline-brand-green"
            >
              <span className="sr-only">Preview {quotes ? "quote" : "proposal"} PDF: </span>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-gray-50 text-gray-600 group-hover:bg-gray-100">
                <FileText size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`${text.sectionTitle} block truncate`}>{row.quote_name || row.quote_number}</span>
                <span className={`${text.label} mt-1 block`}>
                  {row.quote_number} · {quotes ? "Created" : "Updated"} {formatDate(row.date)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                {row.amount != null && <span className={`${text.sectionTitle} block tabular-nums`}>{currency.format(row.amount)}</span>}
                <Pill tone={statusTone(row.status)}>
                  {row.status === "for_approval" ? "For approval" : row.status.charAt(0).toUpperCase() + row.status.slice(1)}
                </Pill>
              </span>
              <ChevronRight size={15} className="shrink-0 text-gray-500" />
            </button>
          </li>
        ))}
      </ul>
      <RecordPdfPreview openHref={quotes ? drive : `${section}?quoteId=${preview?.id ?? ""}`} record={preview} kind={kind} onDismiss={() => setPreview(null)} />
    </div>
  );
}
