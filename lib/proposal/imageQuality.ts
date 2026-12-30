// Keep the 816 × 1056 layout and field coordinates independent of print pixels.
export const PRINT_WIDTH = 816 * 3;
export const PRINT_HEIGHT = 1056 * 3;

export function pdfRenderScale(width: number, height: number) {
  return Math.min(PRINT_WIDTH / width, PRINT_HEIGHT / height);
}
