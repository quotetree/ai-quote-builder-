import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_STYLES, type TemplateElement } from "../../components/proposal-template/proposalTemplateTypes.ts";
import { buildProposalHtml } from "./buildProposalHtml.ts";

test("multiline labels retain editor row spacing beside positioned variables", () => {
  const labels: TemplateElement = {
    id: "labels", type: "text", x: 40, y: 40, w: 200, h: 180,
    styles: { ...DEFAULT_STYLES, fontSize: 14 },
    content: "Subscriber<br><br>Site address<br><br>Authorized contact<br><br>Email",
  };
  const email: TemplateElement = {
    ...labels, id: "email", type: "custom_variable", content: "contact@example.com",
    x: 100, y: 176.5, h: 26,
  };
  const html = buildProposalHtml([{ id: "page", elements: [labels, email] }], {});
  // Six line advances at 14px must span the 136.5px between the two origins.
  assert.match(html, /top:40px;[^"]*line-height:1\.625;padding:0 4px;/);
  assert.match(html, /top:176\.5px;[^"]*line-height:1\.25;padding:2px 4px;/);
});

test("print resolution quote PNGs survive export without JPEG recompression", async (t) => {
  const { pdfRenderScale } = await import("./imageQuality.ts");
  const { prefetchProposalImages } = await import("./buildProposalHtml.ts");
  const { default: sharp } = await import("sharp");
  assert.equal(pdfRenderScale(612, 792), 4);
  const png = await sharp({ create: { width: 2448, height: 3168, channels: 3, background: "white" } })
    .png({ compressionLevel: 1 }).toBuffer();
  assert.ok(png.length > 200_000);
  t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png" },
  }));
  const images = await prefetchProposalImages([{ id: "page", backgroundImage: "quote", elements: [] }]);
  assert.ok(images.quote === "data:image/png;base64," + png.toString("base64"));
});
