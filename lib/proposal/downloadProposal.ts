import toast from "react-hot-toast";

/** Both the project list and the editor must serve the signed copy once completed. */
export async function downloadProposal(quoteId: string, quoteName: string, signed: boolean) {
  const id = toast.loading(signed ? "Downloading signed PDF…" : "Generating proposal PDF…");
  try {
    const response = signed
      ? await fetch(`/api/firma/download-signed?quoteId=${encodeURIComponent(quoteId)}`)
      : await fetch("/api/generate-proposal-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quoteId, quoteName }),
        });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error || "Could not download the proposal.");
    }
    const url = URL.createObjectURL(await response.blob());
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
