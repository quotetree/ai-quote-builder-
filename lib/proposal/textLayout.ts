// Unitless line heights and pixel insets shared by the editor and PDFShift.
export const proposalTextLayout = {
  text: { lineHeight: 1.625, padding: "0 4px", overflowWrap: "break-word", whiteSpace: "normal" },
  custom_variable: { lineHeight: 1.25, padding: "2px 4px", overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
} as const;
