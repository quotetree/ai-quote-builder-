import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesProposal, projectProposals, type ProjectQuote } from "./projectProposals.ts";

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
