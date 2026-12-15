import type { ProposalSignatureStatus } from "@/components/proposal-template/proposalTemplateTypes";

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

/** Quotes are ordered newest first. Never count an unused quote as a proposal. */
export function projectProposals(quotes: ProjectQuote[]) {
  const saved = quotes
    .filter((q): q is ProposalQuote => q.proposal !== null)
    .sort((a, b) => b.proposal.updated_at.localeCompare(a.proposal.updated_at));
  const available = quotes.filter((q) => !q.proposal);
  return {
    saved,
    available,
    initial: saved.length > 1 ? null : saved[0] ?? available[0] ?? null,
  };
}

export function matchesProposal(quote: ProjectQuote, search: string) {
  return `${quote.quote_number} ${quote.quote_name} ${quote.proposal?.status ?? ""}`
    .toLowerCase().includes(search.trim().toLowerCase());
}
