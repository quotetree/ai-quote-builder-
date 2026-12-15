import type { ProposalSignatureStatus } from "@/components/proposal-template/proposalTemplateTypes";
import type { createClient } from "@/lib/supabase/client";

export interface ProjectQuote {
  id: string;
  quote_number: string;
  quote_name: string;
  proposal: {
    id: string;
    updated_at: string;
    status: ProposalSignatureStatus;
  } | null;
}

export type ProposalQuote = ProjectQuote & { proposal: NonNullable<ProjectQuote["proposal"]> };

/** Shared by the proposal builder and CRM. Never fetch page or recipient data for a list. */
export async function loadProjectProposals(
  supabase: ReturnType<typeof createClient>,
  projectId: string
): Promise<ProjectQuote[]> {
  const { data, error } = await supabase.from("quotes")
    .select("id, quote_number, quote_name, quote_proposals(id, updated_at, proposal_signatures(status))")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((row) => {
    // PostgREST can expose a unique reverse relationship as a singleton or array.
    const p = Array.isArray(row.quote_proposals) ? row.quote_proposals[0] : row.quote_proposals;
    const signature = Array.isArray(p?.proposal_signatures) ? p.proposal_signatures[0] : p?.proposal_signatures;
    return {
      id: row.id,
      quote_name: row.quote_name,
      quote_number: row.quote_number,
      proposal: p ? { id: p.id, updated_at: p.updated_at, status: signature?.status ?? "draft" } : null,
    };
  });
}

/** Quotes are ordered newest first. Never count an unused quote as a proposal. */
export function projectProposals(quotes: ProjectQuote[], linkedQuoteId?: string | null) {
  const saved = quotes
    .filter((q): q is ProposalQuote => q.proposal !== null)
    .sort((a, b) => b.proposal.updated_at.localeCompare(a.proposal.updated_at));
  const available = quotes.filter((q) => !q.proposal);
  return {
    saved,
    available,
    // A stale CRM link should never silently open a different proposal or a blank template.
    initial: linkedQuoteId
      ? saved.find((quote) => quote.id === linkedQuoteId) ?? null
      : saved.length > 1 ? null : saved[0] ?? available[0] ?? null,
  };
}

export function matchesProposal(quote: ProjectQuote, search: string) {
  return `${quote.quote_number} ${quote.quote_name} ${quote.proposal?.status ?? ""}`
    .toLowerCase().includes(search.trim().toLowerCase());
}
