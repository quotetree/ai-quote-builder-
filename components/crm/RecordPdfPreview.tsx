"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Loader2, X } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { fetchProposalPdf } from "@/lib/proposal/downloadProposal";
import { btnIcon, btnSecondary, text } from "./ui";

type PdfRecord = { id: string; quote_name: string; quote_number: string; status: string };

async function fetchQuotePdf(quoteId: string, signal: AbortSignal) {
  const response = await fetch("/api/quotes/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quoteId }),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Could not load the quote PDF.");
  }
  return response.blob();
}

// Render only nearby pages so a long proposal doesn't keep every canvas in memory.
function PdfPage({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      root: canvas.current!.parentElement,
      rootMargin: "800px 0px",
    });
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const target = canvas.current!;
    let cancelled = false;
    let task: RenderTask | undefined;
    async function draw() {
      const page = await pdf.getPage(number);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
      target.style.aspectRatio = `${base.width} / ${base.height}`;
      target.width = Math.round(viewport.width);
      target.height = Math.round(viewport.height);
      task = page.render({ canvasContext: target.getContext("2d")!, viewport });
      await task.promise;
    }
    void draw().catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      task?.cancel();
      target.width = target.height = 0;
    };
  }, [pdf, number, visible]);

  if (failed) return <p role="alert" className="p-4 text-center text-sm">Could not display page {number}. Download the PDF to view it.</p>;
  return (
    <canvas ref={canvas} aria-label={`Page ${number} of ${pdf.numPages}`} role="img"
      className="mx-auto block h-auto w-full max-w-[816px] bg-white shadow-sm" style={{ aspectRatio: "8.5 / 11" }} />
  );
}

export default function RecordPdfPreview({ record, kind, openHref, onDismiss }: {
  openHref: string;
  record: PdfRecord | null;
  kind: "quotes" | "proposals";
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const signed = kind === "proposals" && record?.status === "completed";
  const label = kind === "quotes" ? "Quote" : signed ? "Signed proposal" : "Proposal";

  useEffect(() => {
    if (!record) return;
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, [record]);

  useEffect(() => {
    setError("");
    setPdf(null);
    setUrl("");
    if (!record) return;
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl: string | undefined;
    let task: PDFDocumentLoadingTask | undefined;

    async function load(row: PdfRecord) {
      const blob = kind === "quotes"
        ? await fetchQuotePdf(row.id, signal)
        : await fetchProposalPdf(row.id, row.quote_name, signed, signal);
      if (signal.aborted) return;
      // Reuse the preview bytes for downloads, without requesting a second export.
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      const [pdfjs, data] = await Promise.all([import("pdfjs-dist"), blob.arrayBuffer()]);
      if (signal.aborted) return;
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      if (!signal.aborted) setPdf(doc);
    }
    void load(record).catch((err) => {
      if (signal.aborted) return;
      setError(objectUrl ? "Could not display the preview. Download the PDF to view it."
        : err instanceof Error ? err.message : "Could not load the PDF.");
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      void task?.destroy();
    };
  }, [record, kind, signed, retry]);

  if (!record) return null;
  const openLabel = kind === "quotes" ? "Open in Drive" : "Open in Proposal";
  const filename = `${record.quote_number}_${record.quote_name}_${label}.pdf`.replace(/[\\/:*?"<>|]/g, "_");
  return (
    <dialog ref={dialog} aria-labelledby="record-preview-title" onCancel={onDismiss}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}
      className="m-auto h-[90dvh] w-[94vw] max-w-4xl overflow-hidden rounded-xl bg-white p-0 shadow-xl backdrop:bg-black/50">
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="record-preview-title" className={`${text.sectionTitle} truncate`}>{record.quote_name || record.quote_number}</h2>
            <p className={text.label}>{label} PDF · {record.quote_number}{pdf && ` · ${pdf.numPages} ${pdf.numPages === 1 ? "page" : "pages"}`}</p>
          </div>
          <Link href={openHref} className={btnSecondary} aria-label={openLabel} title={openLabel}>
            <ExternalLink size={15} /><span className="hidden sm:inline">{openLabel}</span>
          </Link>
          {url && <a href={url} download={filename} className={btnSecondary} aria-label="Download PDF">
            <Download size={15} /><span className="hidden sm:inline">Download PDF</span>
          </a>}
          <button type="button" className={btnIcon} aria-label="Close PDF preview" onClick={onDismiss}><X size={18} /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-gray-100 p-2 sm:p-5">
          {error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p role="alert" className={text.body}>{error}</p>
              {!url && <button type="button" className={btnSecondary} onClick={() => setRetry((n) => n + 1)}>Retry</button>}
            </div>
          ) : pdf ? (
            Array.from({ length: pdf.numPages }, (_, i) => <PdfPage key={i} pdf={pdf} number={i + 1} />)
          ) : (
            <p role="status" className={`${text.secondary} flex h-full items-center justify-center gap-2`}>
              <Loader2 size={16} className="animate-spin" /> Loading PDF…
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
