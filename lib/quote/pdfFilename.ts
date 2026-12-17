// HTTP headers must remain ASCII. Supply a readable fallback and the UTF-8 name
// separately so browsers can retain punctuation and non-Latin customer names.
export function quotePdfDisposition(number: string, name: string) {
  const filename = new TextDecoder().decode(new TextEncoder().encode(
    `${number}_${name}.pdf`
  )).replace(/[\u0000-\u001f\u007f-\u009f"\\/]/g, "_");
  const fallback = filename.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e]|%/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g,
    char => "%" + char.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
