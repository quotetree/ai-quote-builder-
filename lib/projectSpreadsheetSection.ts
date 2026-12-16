import type { SpreadsheetSection } from "@/types/database";

const makeRow = (): SpreadsheetSection["rows"][number] => ({
  id: crypto.randomUUID(),
  custom_label: "",
  product_id: null,
  product_name: "",
  product_code: "",
  list_price: 0,
  sales_price: 0,
  discount: 0,
  quantity: 1,
});

export const makeSection = (label: string, rowCount = 3): SpreadsheetSection => ({
  id: crypto.randomUUID(),
  label,
  rows: Array.from({ length: rowCount }, makeRow),
});
