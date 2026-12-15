"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { formatDate } from "@/lib/crm/constants";
import { loadProjectProposals, projectProposals } from "@/lib/proposal/projectProposals";
import { createClient } from "@/lib/supabase/client";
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
        ? "Open the quote folder to build quotes for this project."
        : "Open the proposal builder to create a proposal for this project."}
      action={
        <Link href={quotes ? drive : section} className={btnPrimary}>
          <ExternalLink size={14} /> {quotes ? "Open quote folder" : "Open proposal builder"}
        </Link>
      }
    />
  );

  return (
    <div className="divide-y divide-gray-100">
      <div className="flex items-center justify-between px-4 py-3">
        <span className={text.sectionTitle}>{quotes ? "Quotes" : "Proposals"} ({rows.length})</span>
        <Link href={section} className="text-xs font-medium text-green-700 hover:underline">
          {quotes ? "Open quote log" : "Open proposals"}
        </Link>
      </div>
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`${section}${quotes ? "&" : "?"}quoteId=${row.id}`}
              prefetch={false}
              className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50"
            >
              <div className="min-w-0 flex-1">
                <p className={`${text.sectionTitle} truncate`}>{row.quote_name || row.quote_number}</p>
                <p className={`${text.label} mt-0.5`}>
                  {row.quote_number} · {quotes ? "Created" : "Updated"} {formatDate(row.date)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                {row.amount != null && <p className={`${text.body} tabular-nums`}>{currency.format(row.amount)}</p>}
                <Pill tone={statusTone(row.status)}>
                  {row.status === "for_approval" ? "For approval" : row.status.charAt(0).toUpperCase() + row.status.slice(1)}
                </Pill>
              </div>
              <ExternalLink size={14} className="shrink-0 text-gray-400" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
