export type OpportunityStatus = "open" | "won" | "lost";
export type StageKind = "open" | "won" | "lost";
export type ActivityKind = "note" | "call" | "email";

export type TaskStatus = "open" | "done";
export type TaskPriority = "low" | "normal" | "high";

export interface CrmStage {
  id: string;
  organization_id: string;
  name: string;
  position: number;
  probability: number;
  kind: StageKind;
  created_at: string;
}

export interface CrmAccount {
  custom_fields?: CrmCustomField[];
  id: string;
  organization_id: string;
  name: string;
  type: string;
  website: string | null;
  industry: string | null;
  phone: string | null;
  billing_address: string | null;
  shipping_address: string | null;
  owner_id: string | null;
  source: string | null;
  notes: string | null;
  priority: string | null;
  territory: string | null;
  classification: string | null;
  relationship_status: string | null;
  lifecycle: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmContact {
  custom_fields?: CrmCustomField[];
  id: string;
  organization_id: string;
  account_id: string | null;
  name: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  role: string | null;
  department: string | null;
  decision_authority: string | null;
  relationship_strength: string | null;
  owner_id: string | null;
  source: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmOpportunity {
  custom_fields?: CrmCustomField[];
  id: string;
  organization_id: string;
  name: string;
  account_id: string | null;
  contact_id: string | null;
  stage_id: string | null;
  amount: number;
  probability: number | null;
  close_date: string | null;
  owner_id: string | null;
  status: OpportunityStatus;
  source: string | null;
  notes: string | null;
  tags: string[];
  installation_address?: string | null;
  project_id: string | null;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmActivity {
  id: string;
  organization_id: string;
  kind: ActivityKind;
  subject: string | null;
  body: string | null;
  account_id: string | null;
  contact_id: string | null;
  opportunity_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface CrmTask {
  id: string;
  organization_id: string;
  title: string;
  notes: string | null;
  due_date: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string | null;
  opportunity_id: string | null;
  account_id: string | null;
  contact_id: string | null;
  created_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmMember {
  user_id: string;
  full_name: string | null;
  email: string | null;
}

export type CrmView = "opportunities" | "accounts" | "contacts";
export type CrmLayout = "list" | "kanban";

export interface CrmCustomField {
  shared?: boolean;
  id: string;
  section: string;
  label: string;
  type: "text" | "tel" | "email" | "date" | "number" | "url";
  value: string;
}
