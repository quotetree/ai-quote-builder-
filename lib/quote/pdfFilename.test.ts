import assert from "node:assert/strict";
import { test } from "node:test";
import { quotePdfDisposition } from "./pdfFilename.ts";

for (const name of ["Martha’s Village & Kitchen", "Martha's Village", "Café — 東京 (HQ) 🌳", "100% * complete", "Plain quote"]) {
  test("PDF response preserves " + name, () => {
    const header = quotePdfDisposition("Q-0001", name);
    const response = new Response(null, { headers: { "Content-Disposition": header } });
    assert.equal(response.status, 200);
    assert.match(header, /^[\x20-\x7e]+$/);
    assert.equal(decodeURIComponent(header.split("UTF-8''")[1]), "Q-0001_" + name + ".pdf");
    if (name.startsWith("Martha’s")) assert.ok(header.includes("filename=\"Q-0001_Martha's Village & Kitchen.pdf\""));
  });
}
test("quotes, path separators and line breaks stay out of the filename", () => {
  const header = quotePdfDisposition("Q/1", 'A"\\B\r\nX');
  assert.equal(decodeURIComponent(header.split("UTF-8''")[1]), "Q_1_A__B__X.pdf");
});
