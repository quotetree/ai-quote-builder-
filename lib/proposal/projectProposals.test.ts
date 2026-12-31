import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadProjectProposals, matchesProposal, projectProposals, type ProjectQuote } from "./projectProposals.ts";

function quote(number: number, saved = false): ProjectQuote {
  return {
    id: `q${number}`,
    quote_number: `Q-000${number}`,
    quote_name: `Phase ${number}`,
    proposal: saved
      ? { id: `p${number}`, updated_at: `2026-12-0${number}`, status: "draft" }
      : null,
  };
}

describe("project proposal navigation", () => {
  it("opens only the saved proposal selected in CRM, never an unrelated fallback", () => {
    const quotes = [quote(3), quote(2, true), quote(1, true)];
    assert.equal(projectProposals(quotes, "q1").initial?.proposal?.id, "p1");
    assert.equal(projectProposals(quotes, "q3").initial, null);
    assert.equal(projectProposals([quote(2, true)], "another-project").initial, null);
    assert.equal(projectProposals([quote(1)], "q1").initial, null);
  });

  it("scopes CRM and builder metadata to the linked project and normalizes saved proposals", async () => {
    const client = {
      from(table: string) {
        assert.equal(table, "quotes");
        return this;
      },
      select() { return this; },
      eq(field: string, value: string) {
        assert.deepEqual([field, value], ["project_id", "linked-project"]);
        return this;
      },
      order() {
        return { error: null, data: [
          { ...quote(3), quote_proposals: [] },
          { ...quote(2), quote_proposals: [{ id: "p2", updated_at: "2026-12-02", proposal_signatures: [] }] },
          { ...quote(1), quote_proposals: { id: "p1", updated_at: "2026-12-03", proposal_signatures: { status: "sent" } } },
        ] };
      },
    } as unknown as Parameters<typeof loadProjectProposals>[0];
    const records = await loadProjectProposals(client, "linked-project");
    const { saved } = projectProposals(records);
    assert.deepEqual(saved.map((q) => [q.id, q.proposal.status]), [["q1", "sent"], ["q2", "draft"]]);
  });

  it("allows a template draft before a project has any quotes", () => {
    const { saved, initial } = projectProposals([]);
    assert.equal(saved.length, 0);
    assert.equal(initial, null);
  });

  it("defaults to the newest quote for an unsaved template, not a proposal list", () => {
    const { initial, available, saved } = projectProposals([quote(3), quote(2), quote(1)]);
    assert.equal(saved.length, 0);
    assert.equal(initial?.id, "q3");
    assert.equal(available.length, 3);
  });

  it("opens the sole saved proposal even with several newer quotes", () => {
    const { initial, available } = projectProposals([quote(3), quote(2), quote(1, true)]);
    assert.equal(initial?.proposal?.id, "p1");
    assert.deepEqual(available.map((q) => q.id), ["q3", "q2"]);
  });

  it("finds a revision by its base or full number", () => {
    const revised = { ...quote(1, true), quote_number: "Q-1001-R12" };
    assert.ok(matchesProposal(revised, "Q-1001"));
    assert.ok(matchesProposal(revised, "q-1001-r12"));
    assert.equal(matchesProposal(revised, "Q-1001-R2"), false);
  });

  it("lists only saved proposals, newest update first, and searches names, numbers and status", () => {
    const { initial, saved, available } = projectProposals([quote(1, true), quote(3), quote(2, true)]);
    assert.equal(initial, null);
    assert.deepEqual(saved.map((q) => q.proposal.id), ["p2", "p1"]);
    assert.deepEqual(available.map((q) => q.id), ["q3"]);
    const results = (term: string) => saved.filter((q) => matchesProposal(q, term)).map((q) => q.id);
    assert.deepEqual(results("  PHASE 1 "), ["q1"]);
    assert.deepEqual(results("q-0002"), ["q2"]);
    assert.deepEqual(results("Phase 3"), []);
    assert.deepEqual(results("Draft"), ["q2", "q1"]);
  });
});
