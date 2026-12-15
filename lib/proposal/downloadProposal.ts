import toast from "react-hot-toast";

/** CRM previews and downloads must serve the signed copy once completed. */
export async function fetchProposalPdf(quoteId: string, quoteName: string, signed: boolean, signal?: AbortSignal) {
  const response = signed
    ? await fetch(`/api/firma/download-signed?quoteId=${encodeURIComponent(quoteId)}`, { signal })
    : await fetch("/api/generate-proposal-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteId, quoteName }),
        signal,
      });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Could not load the proposal PDF.");
  }
  return response.blob();
}

export async function downloadProposal(quoteId: string, quoteName: string, signed: boolean) {
  const id = toast.loading(signed ? "Downloading signed PDF…" : "Generating proposal PDF…");
  try {
    const url = URL.createObjectURL(await fetchProposalPdf(quoteId, quoteName, signed));
    const a = document.createElement("a");
    a.href = url;
    const name = quoteName.replace(/[^\w\-. ]/g, "").trim() || "proposal";
    a.download = `${name}${signed ? "_signed" : ""}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(signed ? "Signed PDF downloaded" : "Proposal PDF downloaded", { id });
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Could not download the proposal.", { id });
  }
}
