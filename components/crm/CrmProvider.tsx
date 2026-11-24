"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_STAGES, blankToNull, contactDisplayName } from "@/lib/crm/constants";
import type { ImportAccountRecord, ImportContactRecord } from "@/lib/crm/importParser";
import {
  deriveCategoryFromStatus,
  forecastPatchForStage,
  stageKindForCategory,
  todayISO,
} from "@/lib/crm/forecast";
import type {
  ActivityKind,
  CrmAccount,
  CrmActivity,
  CrmContact,
  CrmMember,
  CrmOpportunity,
  CrmStage,
  CrmTask,
  ForecastCategory,
  StageKind,
  TaskPriority,
} from "@/types/crm";

// ── Helpers ──────────────────────────────────────────────────────────────────

const PAGE_SIZE = 1000;

/** True when PostgREST/Postgres says a table (or column) doesn't exist yet. */
function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  return (
    e.code === "42P01" ||
    e.code === "42703" ||
    e.code === "PGRST205" ||
    e.code === "PGRST204" ||
    /schema cache|does not exist/i.test(e.message ?? "")
  );
}

/** Turns database errors into messages a user can act on. */
function friendlyError(err: unknown, fallback: string): Error {
  const e = err as { code?: string; message?: string } | null;
  if (e?.code === "23505") {
    return new Error("That record already exists.");
  }
  return new Error(e?.message || fallback);
}

function normalizeAccount(row: Record<string, unknown>): CrmAccount {
  return {
    type: "prospect",
    website: null,
    industry: null,
    phone: null,
    billing_address: null,
    shipping_address: null,
    owner_id: null,
    source: null,
    notes: null,
    priority: null,
    territory: null,
    classification: null,
    relationship_status: null,
    lifecycle: null,
    ...row,
  } as CrmAccount;
}

function normalizeContact(row: Record<string, unknown>): CrmContact {
  return {
    account_id: null,
    first_name: null,
    last_name: null,
    title: null,
    email: null,
    phone: null,
    mobile: null,
    role: null,
    department: null,
    decision_authority: null,
    relationship_strength: null,
    owner_id: null,
    source: null,
    notes: null,
    ...row,
  } as CrmContact;
}

function normalizeOpportunity(row: Record<string, unknown>): CrmOpportunity {
  return {
    ...row,
    amount: Number(row.amount) || 0,
    tags: Array.isArray(row.tags) ? row.tags : [],
    position: Number(row.position) || 0,
    // Before the forecast migration is applied there's no category column: derive one so the UI still works.
    forecast_category:
      (row.forecast_category as ForecastCategory | undefined) ??
      deriveCategoryFromStatus((row.status as CrmOpportunity["status"]) ?? "open"),
    forecast_reason: (row.forecast_reason as string | null | undefined) ?? null,
  } as CrmOpportunity;
}

function normalizeTask(row: Record<string, unknown>): CrmTask {
  return {
    notes: null,
    due_date: null,
    status: "open",
    priority: "normal",
    assigned_to: null,
    opportunity_id: null,
    account_id: null,
    contact_id: null,
    created_by: null,
    completed_at: null,
    ...row,
  } as CrmTask;
}

const FORECAST_COLUMNS = ["forecast_category", "forecast_reason"] as const;

/** Removes forecast columns from a write while the forecast migration hasn't been applied. */
function withoutForecastColumns<T extends Record<string, unknown>>(patch: T): T {
  const copy: Record<string, unknown> = { ...patch };
  for (const key of FORECAST_COLUMNS) delete copy[key];
  return copy as T;
}

function statusForKind(kind: StageKind | undefined): CrmOpportunity["status"] {
  if (kind === "won") return "won";
  if (kind === "lost") return "lost";
  return "open";
}

// ── Context shape ────────────────────────────────────────────────────────────

export type NewAccountInput = Partial<Omit<CrmAccount, "id" | "organization_id">> & { name: string };
export type NewContactInput = Partial<Omit<CrmContact, "id" | "organization_id">> & { name: string };
export type NewOpportunityInput = Partial<
  Omit<CrmOpportunity, "id" | "organization_id" | "created_at" | "updated_at">
> & { name: string };

export interface NewTaskInput {
  title: string;
  notes?: string | null;
  due_date?: string | null;
  priority?: TaskPriority;
  assigned_to?: string | null;
  opportunity_id?: string | null;
  account_id?: string | null;
  contact_id?: string | null;
}

export interface ActivityFilter {
  accountId?: string;
  contactId?: string;
  opportunityId?: string;
}

export interface LogActivityInput {
  kind: ActivityKind;
  subject?: string;
  body?: string;
  accountId?: string | null;
  contactId?: string | null;
  opportunityId?: string | null;
}

interface CrmContextValue {
  loading: boolean;
  /** CRM tables aren't in the database yet (migration not applied). */
  setupNeeded: boolean;
  loadError: string | null;
  /** The forecast columns exist (migration 20261125000000 applied). */
  forecastReady: boolean;
  /** The tasks table exists (migration 20261125000000 applied). */
  tasksReady: boolean;
  organizationId: string | null;
  userId: string | null;
  members: CrmMember[];
  stages: CrmStage[];
  accounts: CrmAccount[];
  contacts: CrmContact[];
  opportunities: CrmOpportunity[];
  tasks: CrmTask[];

  accountById: (id: string | null | undefined) => CrmAccount | undefined;
  contactById: (id: string | null | undefined) => CrmContact | undefined;
  stageById: (id: string | null | undefined) => CrmStage | undefined;
  ownerName: (id: string | null | undefined) => string;
  refresh: () => Promise<void>;

  createAccount: (input: NewAccountInput) => Promise<CrmAccount>;
  updateAccount: (id: string, patch: Partial<CrmAccount>) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;

  createContact: (input: NewContactInput) => Promise<CrmContact>;
  updateContact: (id: string, patch: Partial<CrmContact>) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;

  createOpportunity: (
    input: NewOpportunityInput,
    options?: { createProject?: boolean }
  ) => Promise<CrmOpportunity>;
  updateOpportunity: (id: string, patch: Partial<CrmOpportunity>) => Promise<void>;
  /** Moves to a stage; `beforeId` places the card above that card, otherwise at the end. */
  moveOpportunity: (id: string, stageId: string, beforeId?: string | null) => Promise<void>;
  deleteOpportunity: (id: string) => Promise<void>;
  /** Creates (or returns the existing) project folder for an opportunity. */
  ensureOpportunityProject: (id: string) => Promise<string | null>;

  createStage: (input: { name: string; probability: number; kind: StageKind }) => Promise<void>;
  updateStage: (
    id: string,
    patch: Partial<Pick<CrmStage, "name" | "probability" | "kind">>
  ) => Promise<void>;
  deleteStage: (id: string, moveToId: string | null) => Promise<void>;
  reorderStages: (orderedIds: string[]) => Promise<void>;

  importAccounts: (records: ImportAccountRecord[]) => Promise<{ created: number; existing: number }>;
  importContacts: (
    records: ImportContactRecord[]
  ) => Promise<{ created: number; existing: number; accountsCreated: number }>;

  loadActivities: (filter: ActivityFilter) => Promise<CrmActivity[]>;
  logActivity: (input: LogActivityInput) => Promise<CrmActivity>;
  deleteActivity: (id: string) => Promise<void>;

  createTask: (input: NewTaskInput) => Promise<CrmTask>;
  updateTask: (id: string, patch: Partial<CrmTask>) => Promise<void>;
  /** Marks a task done (or re-opens it). */
  setTaskDone: (id: string, done: boolean) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
}

const CrmContext = createContext<CrmContextValue | null>(null);

export function useCrm(): CrmContextValue {
  const ctx = useContext(CrmContext);
  if (!ctx) throw new Error("useCrm must be used inside <CrmProvider>");
  return ctx;
}

// ── Provider ─────────────────────────────────────────────────────────────────

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [members, setMembers] = useState<CrmMember[]>([]);
  const [stages, setStages] = useState<CrmStage[]>([]);
  const [accounts, setAccounts] = useState<CrmAccount[]>([]);
  const [contacts, setContacts] = useState<CrmContact[]>([]);
  const [opportunities, setOpportunities] = useState<CrmOpportunity[]>([]);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [forecastReady, setForecastReady] = useState(true);
  const [tasksReady, setTasksReady] = useState(true);

  // Latest snapshots for actions that must read current state without re-creating callbacks.
  const stagesRef = useRef(stages);
  const accountsRef = useRef(accounts);
  const contactsRef = useRef(contacts);
  const opportunitiesRef = useRef(opportunities);
  const tasksRef = useRef(tasks);
  const forecastReadyRef = useRef(forecastReady);
  stagesRef.current = stages;
  accountsRef.current = accounts;
  contactsRef.current = contacts;
  opportunitiesRef.current = opportunities;
  tasksRef.current = tasks;
  forecastReadyRef.current = forecastReady;

  const fetchAll = useCallback(
    async (table: string, orderColumn: string, ascending: boolean): Promise<Record<string, unknown>[]> => {
      const rows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from(table)
          .select("*")
          .order(orderColumn, { ascending })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data?.length) break;
        rows.push(...(data as Record<string, unknown>[]));
        if (data.length < PAGE_SIZE) break;
      }
      return rows;
    },
    [supabase]
  );

  const reloadAccounts = useCallback(async () => {
    const rows = await fetchAll("client_accounts", "name", true);
    setAccounts(rows.map(normalizeAccount));
  }, [fetchAll]);

  const reloadContacts = useCallback(async () => {
    const rows = await fetchAll("client_contacts", "name", true);
    setContacts(rows.map(normalizeContact));
  }, [fetchAll]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");
      setUserId(user.id);

      const { data: membership, error: membershipError } = await supabase
        .from("organization_memberships")
        .select("organization_id")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1);
      if (membershipError) throw membershipError;
      const orgId = membership?.[0]?.organization_id as string | undefined;
      if (!orgId) throw new Error("No organization found for your account.");
      setOrganizationId(orgId);

      // Stages first: if the CRM migration isn't applied this fails with "missing table".
      let stageRows = await fetchAll("crm_stages", "position", true);
      if (stageRows.length === 0) {
        const { error: seedError } = await supabase.from("crm_stages").upsert(
          DEFAULT_STAGES.map((s, i) => ({
            organization_id: orgId,
            name: s.name,
            probability: s.probability,
            kind: s.kind,
            position: i,
          })),
          { onConflict: "organization_id,name_key", ignoreDuplicates: true }
        );
        if (seedError) throw seedError;
        stageRows = await fetchAll("crm_stages", "position", true);
      }
      setStages(stageRows as unknown as CrmStage[]);

      const [accountRows, contactRows, opportunityRows] = await Promise.all([
        fetchAll("client_accounts", "name", true),
        fetchAll("client_contacts", "name", true),
        fetchAll("crm_opportunities", "created_at", false),
      ]);
      setAccounts(accountRows.map(normalizeAccount));
      setContacts(contactRows.map(normalizeContact));
      setOpportunities(opportunityRows.map(normalizeOpportunity));

      // Forecast + tasks come from a later migration. Detect it so the app still works without it.
      const { error: forecastProbeError } = await supabase
        .from("crm_opportunities")
        .select("forecast_category")
        .limit(1);
      setForecastReady(!forecastProbeError);
      try {
        const taskRows = await fetchAll("crm_tasks", "created_at", false);
        setTasks(taskRows.map(normalizeTask));
        setTasksReady(true);
      } catch (err) {
        if (!isMissingSchemaError(err)) console.warn("[crm] could not load tasks:", err);
        setTasks([]);
        setTasksReady(false);
      }

      // Team members for the Owner dropdowns (RPC bypasses profile RLS). Fail soft.
      try {
        const { data: memberRows, error: memberError } = await supabase.rpc("get_organization_members", {
          p_user_id: user.id,
        });
        if (memberError) throw memberError;
        setMembers(
          (memberRows ?? []).map((m: { user_id: string; full_name: string | null; email: string | null }) => ({
            user_id: m.user_id,
            full_name: m.full_name,
            email: m.email,
          }))
        );
      } catch (err) {
        console.warn("[crm] could not load team members:", err);
        setMembers([{ user_id: user.id, full_name: null, email: user.email ?? null }]);
      }

      setSetupNeeded(false);
    } catch (err) {
      if (isMissingSchemaError(err)) {
        setSetupNeeded(true);
      } else {
        console.error("[crm] load failed:", err);
        setLoadError((err as Error)?.message ?? "Could not load your CRM.");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, fetchAll]);

  useEffect(() => {
    void load();
  }, [load]);

  // ── Lookups ──
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const contactMap = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.user_id, m])), [members]);

  const accountById = useCallback((id: string | null | undefined) => (id ? accountMap.get(id) : undefined), [accountMap]);
  const contactById = useCallback((id: string | null | undefined) => (id ? contactMap.get(id) : undefined), [contactMap]);
  const stageById = useCallback((id: string | null | undefined) => (id ? stageMap.get(id) : undefined), [stageMap]);
  const ownerName = useCallback(
    (id: string | null | undefined) => {
      if (!id) return "Unassigned";
      const m = memberMap.get(id);
      return m?.full_name?.trim() || m?.email || "Unknown user";
    },
    [memberMap]
  );

  const requireOrg = useCallback((): string => {
    if (!organizationId) throw new Error("Your CRM is still loading. Try again in a moment.");
    return organizationId;
  }, [organizationId]);

  // ── Accounts ──
  const createAccount = useCallback<CrmContextValue["createAccount"]>(
    async (input) => {
      const orgId = requireOrg();
      const { data, error } = await supabase
        .from("client_accounts")
        .insert({ type: "prospect", owner_id: userId, ...input, name: input.name.trim(), organization_id: orgId })
        .select("*")
        .single();
      if (error) {
        throw error.code === "23505"
          ? new Error(`An account named "${input.name.trim()}" already exists.`)
          : friendlyError(error, "Could not create the account.");
      }
      const account = normalizeAccount(data);
      setAccounts((prev) => [...prev, account].sort((a, b) => a.name.localeCompare(b.name)));
      return account;
    },
    [supabase, requireOrg, userId]
  );

  const updateAccount = useCallback<CrmContextValue["updateAccount"]>(
    async (id, patch) => {
      const before = accountsRef.current.find((a) => a.id === id);
      if (!before) return;
      setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      const { error } = await supabase
        .from("client_accounts")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        setAccounts((prev) => prev.map((a) => (a.id === id ? before : a)));
        throw error.code === "23505"
          ? new Error("Another account already has that name.")
          : friendlyError(error, "Could not save the account.");
      }
    },
    [supabase]
  );

  const deleteAccount = useCallback<CrmContextValue["deleteAccount"]>(
    async (id) => {
      const { error } = await supabase.from("client_accounts").delete().eq("id", id);
      if (error) throw friendlyError(error, "Could not delete the account.");
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      // The database detaches contacts / opportunities (ON DELETE SET NULL); mirror that locally.
      setContacts((prev) => prev.map((c) => (c.account_id === id ? { ...c, account_id: null } : c)));
      setOpportunities((prev) => prev.map((o) => (o.account_id === id ? { ...o, account_id: null } : o)));
      setTasks((prev) => prev.filter((t) => t.account_id !== id));
    },
    [supabase]
  );

  // ── Contacts ──
  const createContact = useCallback<CrmContextValue["createContact"]>(
    async (input) => {
      const orgId = requireOrg();
      const name = contactDisplayName({
        name: input.name,
        first_name: input.first_name ?? null,
        last_name: input.last_name ?? null,
      });
      const { data, error } = await supabase
        .from("client_contacts")
        .insert({ owner_id: userId, ...input, name, organization_id: orgId })
        .select("*")
        .single();
      if (error) {
        throw error.code === "23505"
          ? new Error(`"${name}" is already saved as a contact for that account.`)
          : friendlyError(error, "Could not create the contact.");
      }
      const contact = normalizeContact(data);
      setContacts((prev) => [...prev, contact].sort((a, b) => a.name.localeCompare(b.name)));
      return contact;
    },
    [supabase, requireOrg, userId]
  );

  const updateContact = useCallback<CrmContextValue["updateContact"]>(
    async (id, patch) => {
      const before = contactsRef.current.find((c) => c.id === id);
      if (!before) return;
      setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      const { error } = await supabase
        .from("client_contacts")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        setContacts((prev) => prev.map((c) => (c.id === id ? before : c)));
        throw error.code === "23505"
          ? new Error("That contact already exists under this account.")
          : friendlyError(error, "Could not save the contact.");
      }
    },
    [supabase]
  );

  const deleteContact = useCallback<CrmContextValue["deleteContact"]>(
    async (id) => {
      const { error } = await supabase.from("client_contacts").delete().eq("id", id);
      if (error) throw friendlyError(error, "Could not delete the contact.");
      setContacts((prev) => prev.filter((c) => c.id !== id));
      setOpportunities((prev) => prev.map((o) => (o.contact_id === id ? { ...o, contact_id: null } : o)));
      setTasks((prev) => prev.filter((t) => t.contact_id !== id));
    },
    [supabase]
  );

  // ── Opportunities ──
  const nextPositionIn = useCallback((stageId: string | null): number => {
    const inStage = opportunitiesRef.current.filter((o) => o.stage_id === stageId);
    return inStage.length === 0 ? 1 : Math.max(...inStage.map((o) => o.position)) + 1;
  }, []);

  /** Creates the project (quote folder) for an opportunity and links it. Returns the project id. */
  const createProjectFor = useCallback(
    async (opportunity: CrmOpportunity): Promise<string | null> => {
      const orgId = requireOrg();
      const account = opportunity.account_id ? accountsRef.current.find((a) => a.id === opportunity.account_id) : undefined;
      const contact = opportunity.contact_id ? contactsRef.current.find((c) => c.id === opportunity.contact_id) : undefined;

      const { data: project, error } = await supabase
        .from("projects")
        .insert({
          user_id: userId,
          organization_id: orgId,
          project_name: opportunity.name,
          product_families: [],
          client_company: blankToNull(account?.name),
          client_name: blankToNull(contact ? contactDisplayName(contact) : null),
          installation_address: blankToNull(account?.shipping_address ?? account?.billing_address),
        })
        .select("id")
        .single();
      if (error) throw friendlyError(error, "Could not create the project.");

      const projectId = project.id as string;
      const { error: linkError } = await supabase
        .from("crm_opportunities")
        .update({ project_id: projectId, updated_at: new Date().toISOString() })
        .eq("id", opportunity.id);
      if (linkError) throw friendlyError(linkError, "Could not link the project.");

      setOpportunities((prev) => prev.map((o) => (o.id === opportunity.id ? { ...o, project_id: projectId } : o)));
      // Tell the sidebar to refresh its project list.
      window.dispatchEvent(new CustomEvent("projectUpdated"));
      return projectId;
    },
    [supabase, requireOrg, userId]
  );

  const createOpportunity = useCallback<CrmContextValue["createOpportunity"]>(
    async (input, options) => {
      const orgId = requireOrg();
      const stageList = stagesRef.current;
      const stage =
        (input.stage_id && stageList.find((s) => s.id === input.stage_id)) ||
        stageList.find((s) => s.kind === "open") ||
        stageList[0];

      // A project created straight into a closed stage starts as Won / Stale; otherwise Non-forecasted.
      const stagePatch = forecastPatchForStage(
        { forecast_category: "non_forecasted", close_date: null },
        stage?.kind ?? "open"
      );
      const row = {
        owner_id: userId,
        created_by: userId,
        ...input,
        name: input.name.trim(),
        organization_id: orgId,
        stage_id: stage?.id ?? null,
        status: statusForKind(stage?.kind),
        probability: input.probability ?? stage?.probability ?? null,
        position: nextPositionIn(stage?.id ?? null),
        forecast_category: input.forecast_category ?? stagePatch.forecast_category ?? "non_forecasted",
        close_date: input.close_date ?? stagePatch.close_date ?? null,
      };
      const { data, error } = await supabase
        .from("crm_opportunities")
        .insert(forecastReadyRef.current ? row : withoutForecastColumns(row))
        .select("*")
        .single();
      if (error) throw friendlyError(error, "Could not create the opportunity.");

      let opportunity = normalizeOpportunity(data);
      setOpportunities((prev) => [opportunity, ...prev]);

      if (options?.createProject) {
        try {
          const projectId = await createProjectFor(opportunity);
          opportunity = { ...opportunity, project_id: projectId };
        } catch (err) {
          // The opportunity exists either way; the project can be created later from its page.
          console.warn("[crm] opportunity created but project creation failed:", err);
        }
      }
      return opportunity;
    },
    [supabase, requireOrg, userId, nextPositionIn, createProjectFor]
  );

  const updateOpportunity = useCallback<CrmContextValue["updateOpportunity"]>(
    async (id, patch) => {
      const before = opportunitiesRef.current.find((o) => o.id === id);
      if (!before) return;

      let fullPatch: Partial<CrmOpportunity> = { ...patch };

      // Choosing a forecast category that needs a different kind of stage (Won → a won stage,
      // Stale → a lost stage, anything else → an open stage) moves the project there too.
      if (
        patch.forecast_category &&
        patch.forecast_category !== before.forecast_category &&
        patch.stage_id === undefined
      ) {
        const wantKind = stageKindForCategory(patch.forecast_category);
        const currentKind = stagesRef.current.find((s) => s.id === before.stage_id)?.kind ?? "open";
        if (currentKind !== wantKind) {
          const target = stagesRef.current
            .filter((s) => s.kind === wantKind)
            .sort((a, b) => a.position - b.position)[0];
          if (target) fullPatch.stage_id = target.id;
        }
      }

      if (fullPatch.stage_id && fullPatch.stage_id !== before.stage_id) {
        const stage = stagesRef.current.find((s) => s.id === fullPatch.stage_id);
        fullPatch.status = statusForKind(stage?.kind);
        if (patch.probability === undefined && stage) fullPatch.probability = stage.probability;
        fullPatch.position = nextPositionIn(fullPatch.stage_id);
        // The stage decides the forecast unless the caller set it explicitly.
        if (stage) fullPatch = { ...forecastPatchForStage(before, stage.kind), ...fullPatch };
      }

      if (!forecastReadyRef.current) fullPatch = withoutForecastColumns(fullPatch);

      setOpportunities((prev) => prev.map((o) => (o.id === id ? { ...o, ...fullPatch } : o)));
      const { error } = await supabase
        .from("crm_opportunities")
        .update({ ...fullPatch, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        setOpportunities((prev) => prev.map((o) => (o.id === id ? before : o)));
        throw friendlyError(error, "Could not save the opportunity.");
      }
    },
    [supabase, nextPositionIn]
  );

  const moveOpportunity = useCallback<CrmContextValue["moveOpportunity"]>(
    async (id, stageId, beforeId) => {
      const current = opportunitiesRef.current;
      const before = current.find((o) => o.id === id);
      const stage = stagesRef.current.find((s) => s.id === stageId);
      if (!before || !stage) return;

      const column = current
        .filter((o) => o.stage_id === stageId && o.id !== id)
        .sort((a, b) => a.position - b.position);

      let position: number;
      const beforeIndex = beforeId ? column.findIndex((o) => o.id === beforeId) : -1;
      if (beforeIndex === -1) {
        position = column.length === 0 ? 1 : column[column.length - 1].position + 1;
      } else if (beforeIndex === 0) {
        position = column[0].position - 1;
      } else {
        position = (column[beforeIndex - 1].position + column[beforeIndex].position) / 2;
      }

      const stageChanged = before.stage_id !== stageId;
      const patch: Partial<CrmOpportunity> = {
        stage_id: stageId,
        position,
        ...(stageChanged ? { status: statusForKind(stage.kind), probability: stage.probability } : {}),
        ...(stageChanged && forecastReadyRef.current ? forecastPatchForStage(before, stage.kind) : {}),
      };

      setOpportunities((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
      const { error } = await supabase
        .from("crm_opportunities")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        setOpportunities((prev) => prev.map((o) => (o.id === id ? before : o)));
        throw friendlyError(error, "Could not move the opportunity.");
      }
    },
    [supabase]
  );

  const deleteOpportunity = useCallback<CrmContextValue["deleteOpportunity"]>(
    async (id) => {
      const { error } = await supabase.from("crm_opportunities").delete().eq("id", id);
      if (error) throw friendlyError(error, "Could not delete the opportunity.");
      setOpportunities((prev) => prev.filter((o) => o.id !== id));
      setTasks((prev) => prev.filter((t) => t.opportunity_id !== id));
    },
    [supabase]
  );

  /** Re-derives the forecast category for projects that were moved into a stage of `kind` in bulk. */
  const syncForecastForStageKind = useCallback(
    async (affected: CrmOpportunity[], kind: StageKind) => {
      if (!forecastReadyRef.current) return;
      const today = todayISO();
      const updates = affected
        .map((o) => ({ id: o.id, patch: forecastPatchForStage(o, kind, today) }))
        .filter((u) => Object.keys(u.patch).length > 0);
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.id, u.patch]));
      setOpportunities((prev) => prev.map((o) => (byId.has(o.id) ? { ...o, ...byId.get(o.id) } : o)));
      await Promise.all(updates.map((u) => supabase.from("crm_opportunities").update(u.patch).eq("id", u.id)));
    },
    [supabase]
  );

  const ensureOpportunityProject = useCallback<CrmContextValue["ensureOpportunityProject"]>(
    async (id) => {
      const opportunity = opportunitiesRef.current.find((o) => o.id === id);
      if (!opportunity) return null;
      if (opportunity.project_id) return opportunity.project_id;
      return createProjectFor(opportunity);
    },
    [createProjectFor]
  );

  // ── Stages ──
  const createStage = useCallback<CrmContextValue["createStage"]>(
    async ({ name, probability, kind }) => {
      const orgId = requireOrg();
      const position = stagesRef.current.length === 0 ? 0 : Math.max(...stagesRef.current.map((s) => s.position)) + 1;
      const { data, error } = await supabase
        .from("crm_stages")
        .insert({ organization_id: orgId, name: name.trim(), probability, kind, position })
        .select("*")
        .single();
      if (error) {
        throw error.code === "23505"
          ? new Error(`A stage named "${name.trim()}" already exists.`)
          : friendlyError(error, "Could not add the stage.");
      }
      setStages((prev) => [...prev, data as unknown as CrmStage].sort((a, b) => a.position - b.position));
    },
    [supabase, requireOrg]
  );

  const updateStage = useCallback<CrmContextValue["updateStage"]>(
    async (id, patch) => {
      const before = stagesRef.current.find((s) => s.id === id);
      if (!before) return;
      setStages((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
      const { error } = await supabase.from("crm_stages").update(patch).eq("id", id);
      if (error) {
        setStages((prev) => prev.map((s) => (s.id === id ? before : s)));
        throw error.code === "23505"
          ? new Error("Another stage already has that name.")
          : friendlyError(error, "Could not save the stage.");
      }
      // Opportunities in a stage follow the stage's open / won / lost meaning.
      if (patch.kind && patch.kind !== before.kind) {
        const status = statusForKind(patch.kind);
        setOpportunities((prev) => prev.map((o) => (o.stage_id === id ? { ...o, status } : o)));
        await supabase.from("crm_opportunities").update({ status }).eq("stage_id", id);
        await syncForecastForStageKind(
          opportunitiesRef.current.filter((o) => o.stage_id === id),
          patch.kind
        );
      }
    },
    [supabase, syncForecastForStageKind]
  );

  const deleteStage = useCallback<CrmContextValue["deleteStage"]>(
    async (id, moveToId) => {
      const target = moveToId ? stagesRef.current.find((s) => s.id === moveToId) : undefined;
      const affected = opportunitiesRef.current.filter((o) => o.stage_id === id);

      if (affected.length > 0) {
        if (!target) throw new Error("Choose a stage to move this stage's opportunities to first.");
        const status = statusForKind(target.kind);
        const { error: moveError } = await supabase
          .from("crm_opportunities")
          .update({ stage_id: target.id, status, probability: target.probability })
          .eq("stage_id", id);
        if (moveError) throw friendlyError(moveError, "Could not move the opportunities.");
        let nextPos = nextPositionIn(target.id);
        setOpportunities((prev) =>
          prev.map((o) =>
            o.stage_id === id
              ? { ...o, stage_id: target.id, status, probability: target.probability, position: nextPos++ }
              : o
          )
        );
        await syncForecastForStageKind(affected, target.kind);
      }

      const { error } = await supabase.from("crm_stages").delete().eq("id", id);
      if (error) throw friendlyError(error, "Could not delete the stage.");
      setStages((prev) => prev.filter((s) => s.id !== id));
    },
    [supabase, nextPositionIn, syncForecastForStageKind]
  );

  const reorderStages = useCallback<CrmContextValue["reorderStages"]>(
    async (orderedIds) => {
      const before = stagesRef.current;
      const byId = new Map(before.map((s) => [s.id, s]));
      const next = orderedIds
        .map((id, index) => {
          const s = byId.get(id);
          return s ? { ...s, position: index } : null;
        })
        .filter((s): s is CrmStage => s !== null);
      setStages(next);
      const results = await Promise.all(
        next.map((s) => supabase.from("crm_stages").update({ position: s.position }).eq("id", s.id))
      );
      if (results.some((r) => r.error)) {
        setStages(before);
        throw new Error("Could not save the new stage order.");
      }
    },
    [supabase]
  );

  // ── Import ──
  const importAccounts = useCallback<CrmContextValue["importAccounts"]>(
    async (records) => {
      const orgId = requireOrg();
      const existingKeys = new Set(accountsRef.current.map((a) => a.name.trim().toLowerCase()));
      const unique = new Map<string, ImportAccountRecord>();
      for (const r of records) {
        const key = r.name.trim().toLowerCase();
        if (key && !unique.has(key)) unique.set(key, r);
      }
      const fresh = Array.from(unique.entries()).filter(([key]) => !existingKeys.has(key));

      for (let i = 0; i < fresh.length; i += 200) {
        const chunk = fresh.slice(i, i + 200).map(([, r]) => ({
          organization_id: orgId,
          owner_id: userId,
          name: r.name.trim(),
          type: r.type?.toLowerCase() || "prospect",
          website: r.website,
          industry: r.industry,
          phone: r.phone,
          billing_address: r.billing_address,
          shipping_address: r.shipping_address,
          source: r.source ?? "Import",
          notes: r.notes,
        }));
        const { error } = await supabase
          .from("client_accounts")
          .upsert(chunk, { onConflict: "organization_id,name_key", ignoreDuplicates: true });
        if (error) throw friendlyError(error, "Import failed while saving accounts.");
      }
      await reloadAccounts();
      return { created: fresh.length, existing: unique.size - fresh.length };
    },
    [supabase, requireOrg, userId, reloadAccounts]
  );

  const importContacts = useCallback<CrmContextValue["importContacts"]>(
    async (records) => {
      const orgId = requireOrg();

      // 1) Make sure every referenced account exists.
      const accountNames = new Map<string, string>();
      for (const r of records) {
        const name = r.account_name?.trim();
        if (name && !accountNames.has(name.toLowerCase())) accountNames.set(name.toLowerCase(), name);
      }
      const knownAccounts = new Set(accountsRef.current.map((a) => a.name.trim().toLowerCase()));
      const newAccounts = Array.from(accountNames.entries()).filter(([key]) => !knownAccounts.has(key));
      for (let i = 0; i < newAccounts.length; i += 200) {
        const chunk = newAccounts.slice(i, i + 200).map(([, name]) => ({
          organization_id: orgId,
          owner_id: userId,
          name,
          source: "Import",
        }));
        const { error } = await supabase
          .from("client_accounts")
          .upsert(chunk, { onConflict: "organization_id,name_key", ignoreDuplicates: true });
        if (error) throw friendlyError(error, "Import failed while creating accounts.");
      }
      const accountRows = await fetchAll("client_accounts", "name", true);
      const normalizedAccounts = accountRows.map(normalizeAccount);
      setAccounts(normalizedAccounts);
      const accountIdByKey = new Map(normalizedAccounts.map((a) => [a.name.trim().toLowerCase(), a.id]));

      // 2) Insert contacts, de-duplicated by account + name.
      const existingKeys = new Set(
        contactsRef.current.map((c) => `${c.account_id ?? ""}|${c.name.trim().toLowerCase()}`)
      );
      const unique = new Map<string, Record<string, unknown>>();
      for (const r of records) {
        const accountId = r.account_name ? accountIdByKey.get(r.account_name.trim().toLowerCase()) ?? null : null;
        const key = `${accountId ?? ""}|${r.name.trim().toLowerCase()}`;
        if (unique.has(key)) continue;
        unique.set(key, {
          organization_id: orgId,
          owner_id: userId,
          account_id: accountId,
          name: r.name.trim(),
          first_name: r.first_name,
          last_name: r.last_name,
          title: r.title,
          email: r.email,
          phone: r.phone,
          mobile: r.mobile,
          role: r.role ? r.role.toLowerCase().replace(/\s+/g, "_") : null,
          department: r.department,
          source: r.source ?? "Import",
          notes: r.notes,
        });
      }
      const fresh = Array.from(unique.entries()).filter(([key]) => !existingKeys.has(key));
      for (let i = 0; i < fresh.length; i += 200) {
        const chunk = fresh.slice(i, i + 200).map(([, row]) => row);
        const { error } = await supabase
          .from("client_contacts")
          .upsert(chunk, { onConflict: "organization_id,account_key,name_key", ignoreDuplicates: true });
        if (error) throw friendlyError(error, "Import failed while saving contacts.");
      }
      await reloadContacts();
      return {
        created: fresh.length,
        existing: unique.size - fresh.length,
        accountsCreated: newAccounts.length,
      };
    },
    [supabase, requireOrg, userId, fetchAll, reloadContacts]
  );

  // ── Activities ──
  const loadActivities = useCallback<CrmContextValue["loadActivities"]>(
    async (filter) => {
      let query = supabase.from("crm_activities").select("*").order("created_at", { ascending: false }).limit(200);
      if (filter.opportunityId) query = query.eq("opportunity_id", filter.opportunityId);
      else if (filter.contactId) query = query.eq("contact_id", filter.contactId);
      else if (filter.accountId) query = query.eq("account_id", filter.accountId);
      const { data, error } = await query;
      if (error) throw friendlyError(error, "Could not load activity.");
      return (data ?? []) as CrmActivity[];
    },
    [supabase]
  );

  const logActivity = useCallback<CrmContextValue["logActivity"]>(
    async (input) => {
      const orgId = requireOrg();
      const { data, error } = await supabase
        .from("crm_activities")
        .insert({
          organization_id: orgId,
          kind: input.kind,
          subject: blankToNull(input.subject),
          body: blankToNull(input.body),
          account_id: input.accountId ?? null,
          contact_id: input.contactId ?? null,
          opportunity_id: input.opportunityId ?? null,
          created_by: userId,
        })
        .select("*")
        .single();
      if (error) throw friendlyError(error, "Could not log that activity.");
      return data as CrmActivity;
    },
    [supabase, requireOrg, userId]
  );

  const deleteActivity = useCallback<CrmContextValue["deleteActivity"]>(
    async (id) => {
      const { error } = await supabase.from("crm_activities").delete().eq("id", id);
      if (error) throw friendlyError(error, "Could not delete that activity.");
    },
    [supabase]
  );

  // ── Tasks ──
  const createTask = useCallback<CrmContextValue["createTask"]>(
    async (input) => {
      const orgId = requireOrg();
      const opportunity = input.opportunity_id
        ? opportunitiesRef.current.find((o) => o.id === input.opportunity_id)
        : undefined;
      const { data, error } = await supabase
        .from("crm_tasks")
        .insert({
          organization_id: orgId,
          title: input.title.trim(),
          notes: blankToNull(input.notes),
          due_date: input.due_date || null,
          priority: input.priority ?? "normal",
          assigned_to: input.assigned_to === undefined ? userId : input.assigned_to,
          opportunity_id: input.opportunity_id ?? null,
          // A task on a project is also visible from that project's account and contact.
          account_id: input.account_id ?? opportunity?.account_id ?? null,
          contact_id: input.contact_id ?? opportunity?.contact_id ?? null,
          created_by: userId,
        })
        .select("*")
        .single();
      if (error) throw friendlyError(error, "Could not create the task.");
      const task = normalizeTask(data);
      setTasks((prev) => [task, ...prev]);
      return task;
    },
    [supabase, requireOrg, userId]
  );

  const updateTask = useCallback<CrmContextValue["updateTask"]>(
    async (id, patch) => {
      const before = tasksRef.current.find((t) => t.id === id);
      if (!before) return;
      const next: Partial<CrmTask> = { ...patch };
      if (next.title !== undefined) next.title = next.title.trim();
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...next } : t)));
      const { error } = await supabase
        .from("crm_tasks")
        .update({ ...next, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        setTasks((prev) => prev.map((t) => (t.id === id ? before : t)));
        throw friendlyError(error, "Could not save the task.");
      }
    },
    [supabase]
  );

  const setTaskDone = useCallback<CrmContextValue["setTaskDone"]>(
    async (id, done) => updateTask(id, { status: done ? "done" : "open", completed_at: done ? new Date().toISOString() : null }),
    [updateTask]
  );

  const deleteTask = useCallback<CrmContextValue["deleteTask"]>(
    async (id) => {
      const { error } = await supabase.from("crm_tasks").delete().eq("id", id);
      if (error) throw friendlyError(error, "Could not delete the task.");
      setTasks((prev) => prev.filter((t) => t.id !== id));
    },
    [supabase]
  );

  const value = useMemo<CrmContextValue>(
    () => ({
      loading,
      setupNeeded,
      loadError,
      forecastReady,
      tasksReady,
      organizationId,
      userId,
      members,
      stages,
      accounts,
      contacts,
      opportunities,
      tasks,
      accountById,
      contactById,
      stageById,
      ownerName,
      refresh: load,
      createAccount,
      updateAccount,
      deleteAccount,
      createContact,
      updateContact,
      deleteContact,
      createOpportunity,
      updateOpportunity,
      moveOpportunity,
      deleteOpportunity,
      ensureOpportunityProject,
      createStage,
      updateStage,
      deleteStage,
      reorderStages,
      importAccounts,
      importContacts,
      loadActivities,
      logActivity,
      deleteActivity,
      createTask,
      updateTask,
      setTaskDone,
      deleteTask,
    }),
    [
      loading, setupNeeded, loadError, forecastReady, tasksReady, tasks, organizationId, userId, members, stages, accounts, contacts, opportunities,
      accountById, contactById, stageById, ownerName, load,
      createAccount, updateAccount, deleteAccount, createContact, updateContact, deleteContact,
      createOpportunity, updateOpportunity, moveOpportunity, deleteOpportunity, ensureOpportunityProject,
      createStage, updateStage, deleteStage, reorderStages, importAccounts, importContacts,
      loadActivities, logActivity, deleteActivity, createTask, updateTask, setTaskDone, deleteTask,
    ]
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}
