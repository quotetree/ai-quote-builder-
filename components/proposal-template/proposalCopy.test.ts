import { test } from "node:test";
import assert from "node:assert/strict";
import { cloneProposalPagesForQuote, DEFAULT_STYLES, QUOTE_PLACEHOLDER_ID, type TemplatePage } from "./proposalTemplateTypes.ts";
import { clearStandardFieldContent } from "../../lib/proposal/standardFields.ts";

test("copying before a quote exists preserves branding without copying customer or signer data from standard fields", () => {
  const box = { x: 10, y: 20, w: 140, h: 30, styles: DEFAULT_STYLES };
  const source: TemplatePage[] = [
    { id: "cover", backgroundImage: "letterhead", elements: [
      { ...box, id: "logo", type: "image", content: "logo-url" },
      { ...box, id: "client", type: "custom_variable", variableName: "Client.Name", content: "Old customer" },
      { ...box, id: "sign", type: "signature", variableName: "old@example.com", content: "signed" },
      { ...box, id: "embedded", type: "quote", content: '{"quoteId":"old"}' },
    ] },
    { id: "price", quoteId: "old", backgroundImage: "old-pricing", elements: [] },
  ];
  const [cover, price] = clearStandardFieldContent(cloneProposalPagesForQuote(source, "", ""));
  assert.notEqual(cover.id, source[0].id);
  assert.equal(cover.backgroundImage, "letterhead");
  assert.deepEqual(cover.elements.map(el => el.content), ["logo-url", "", "", ""]);
  assert.equal(cover.elements[2].variableName, undefined);
  assert.equal(price.quoteId, QUOTE_PLACEHOLDER_ID);
  assert.equal(price.backgroundImage, undefined);
  assert.equal(source[0].elements[1].content, "Old customer");
  assert.equal(source[1].backgroundImage, "old-pricing");
});
