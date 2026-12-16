/**
 * Maps rows from an imported CSV onto CRM account / contact records.
 * Headers are matched loosely ("First Name", "first_name", "FIRSTNAME" all work).
 */

export type ImportKind = "accounts" | "contacts";

export interface ImportAccountRecord {
  name: string;
  type: string | null;
  website: string | null;
  industry: string | null;
  phone: string | null;
  billing_address: string | null;
  shipping_address: string | null;
  source: string | null;
  notes: string | null;
}

export interface ImportContactRecord {
  name: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  role: string | null;
  department: string | null;
  source: string | null;
  notes: string | null;
  /** Account (company) name — matched to or created as an account on import. */
  account_name: string | null;
}

const ACCOUNT_ALIASES: Record<keyof ImportAccountRecord, string[]> = {
  name: ["name", "accountname", "account", "company", "companyname", "organization", "organisation"],
  type: ["type", "accounttype"],
  website: ["website", "url", "site", "web", "websiteurl"],
  industry: ["industry", "vertical", "industryvertical"],
  phone: ["phone", "phonenumber", "telephone", "tel", "workphone"],
  billing_address: ["address", "hqaddress", "billingaddress", "street", "streetaddress"],
  shipping_address: ["shippingaddress"],
  source: ["source", "leadsource"],
  notes: ["notes", "note", "description", "comments"],
};

const CONTACT_ALIASES: Record<keyof ImportContactRecord, string[]> = {
  name: ["name", "fullname", "contactname", "contact"],
  first_name: ["firstname", "first", "givenname"],
  last_name: ["lastname", "last", "surname", "familyname"],
  title: ["title", "jobtitle", "position"],
  email: ["email", "emailaddress", "workemail"],
  phone: ["phone", "phonenumber", "telephone", "tel", "workphone"],
  mobile: ["mobile", "mobilephone", "cell", "cellphone", "mobilenumber"],
  role: ["role", "contactrole"],
  department: ["department", "dept"],
  source: ["source", "leadsource"],
  notes: ["notes", "note", "description", "comments"],
  account_name: ["account", "accountname", "company", "companyname", "organization", "organisation"],
};

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pick(
  row: Record<string, string>,
  aliases: string[],
  headerIndex: Map<string, string>
): string | null {
  for (const alias of aliases) {
    const original = headerIndex.get(alias);
    if (original === undefined) continue;
    const value = (row[original] ?? "").toString().trim();
    if (value) return value;
  }
  return null;
}

export interface ParsedImport<T> {
  records: T[];
  /** Rows dropped because they had no usable name. */
  skipped: number;
  /** Recognised CSV columns, for the preview ("Matched: Name, Phone, …"). */
  matchedColumns: string[];
}

function buildHeaderIndex(rows: Record<string, string>[]): Map<string, string> {
  const index = new Map<string, string>();
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  for (const header of headers) {
    const key = normalizeHeader(header);
    if (key && !index.has(key)) index.set(key, header);
  }
  return index;
}

export function parseAccountRows(rows: Record<string, string>[]): ParsedImport<ImportAccountRecord> {
  const headerIndex = buildHeaderIndex(rows);
  const matched = new Set<string>();
  const records: ImportAccountRecord[] = [];
  let skipped = 0;

  for (const row of rows) {
    const record = {} as ImportAccountRecord;
    for (const field of Object.keys(ACCOUNT_ALIASES) as (keyof ImportAccountRecord)[]) {
      const value = pick(row, ACCOUNT_ALIASES[field], headerIndex);
      (record as unknown as Record<string, string | null>)[field] = value;
      if (value) matched.add(field);
    }
    if (!record.name) {
      skipped += 1;
      continue;
    }
    records.push(record);
  }
  return { records, skipped, matchedColumns: Array.from(matched) };
}

export function parseContactRows(rows: Record<string, string>[]): ParsedImport<ImportContactRecord> {
  const headerIndex = buildHeaderIndex(rows);
  const matched = new Set<string>();
  const records: ImportContactRecord[] = [];
  let skipped = 0;

  for (const row of rows) {
    const record = {} as ImportContactRecord;
    for (const field of Object.keys(CONTACT_ALIASES) as (keyof ImportContactRecord)[]) {
      const value = pick(row, CONTACT_ALIASES[field], headerIndex);
      (record as unknown as Record<string, string | null>)[field] = value;
      if (value) matched.add(field);
    }
    // "Name" wins; otherwise build it from first + last.
    const composed = [record.first_name, record.last_name].filter(Boolean).join(" ").trim();
    const name = (record.name ?? "").trim() || composed;
    if (!name) {
      skipped += 1;
      continue;
    }
    record.name = name;
    records.push(record);
  }
  return { records, skipped, matchedColumns: Array.from(matched) };
}
