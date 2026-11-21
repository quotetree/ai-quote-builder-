/**
 * Standard proposal fields.
 *
 * These are always available in the proposal builder's variable list (they cannot
 * be renamed or deleted) and are auto-filled from the project's client details
 * that the user enters on the Create Project sheet.
 */

import type { TemplatePage } from "@/components/proposal-template/proposalTemplateTypes";

/** Columns on the `projects` table that back the standard fields. */
export type ProjectDetailKey =
  | "client_name"
  | "client_company"
  | "sender_name"
  | "sender_company"
  | "installation_address";

export type ProjectClientDetails = Record<ProjectDetailKey, string>;

export const EMPTY_PROJECT_CLIENT_DETAILS: ProjectClientDetails = {
  client_name: "",
  client_company: "",
  sender_name: "",
  sender_company: "",
  installation_address: "",
};

export interface StandardProposalField {
  /** Proposal variable name — what's stored in `element.variableName`. */
  variableName: string;
  /** Column on `projects` that supplies the value. */
  projectKey: ProjectDetailKey;
  /** Human label used in the Create Project sheet. */
  label: string;
}

export const STANDARD_PROPOSAL_FIELDS: readonly StandardProposalField[] = [
  { variableName: "Client.Name", projectKey: "client_name", label: "Client name" },
  { variableName: "Client.Company", projectKey: "client_company", label: "Client company" },
  { variableName: "Sender.Name", projectKey: "sender_name", label: "Sender name" },
  { variableName: "Sender.Company", projectKey: "sender_company", label: "Sender company" },
  { variableName: "Installation.Address", projectKey: "installation_address", label: "Installation address" },
];

export const STANDARD_VARIABLE_NAMES: readonly string[] = STANDARD_PROPOSAL_FIELDS.map(
  (f) => f.variableName
);

const STANDARD_NAME_SET = new Set<string>(STANDARD_VARIABLE_NAMES);

export function isStandardVariable(variableName: string | undefined | null): boolean {
  return !!variableName && STANDARD_NAME_SET.has(variableName);
}

/**
 * Ensures every standard field is present (and listed first) in a variable list,
 * e.g. one restored from localStorage that predates the standard fields.
 */
export function mergeStandardFields(variables: string[]): string[] {
  const rest = variables.filter((v) => !STANDARD_NAME_SET.has(v));
  return [...STANDARD_VARIABLE_NAMES, ...rest];
}

type ProjectDetailsRow = Partial<Record<ProjectDetailKey, string | null>> | null | undefined;

/** Maps a project row to `{ "Client.Name": "Acme", ... }`, omitting blank values. */
export function getStandardFieldValues(row: ProjectDetailsRow): Record<string, string> {
  const values: Record<string, string> = {};
  if (!row) return values;
  for (const field of STANDARD_PROPOSAL_FIELDS) {
    const raw = row[field.projectKey];
    const trimmed = typeof raw === "string" ? raw.trim() : "";
    if (trimmed) values[field.variableName] = trimmed;
  }
  return values;
}

/**
 * Blanks the content of standard-field elements. Used when a proposal is copied
 * from another project so the previous client's details never carry over — the
 * builder then re-fills them from the current project.
 */
export function clearStandardFieldContent(pages: TemplatePage[]): TemplatePage[] {
  return pages.map((page) => ({
    ...page,
    elements: page.elements.map((el) =>
      el.type === "custom_variable" && isStandardVariable(el.variableName)
        ? { ...el, content: "" }
        : el
    ),
  }));
}
