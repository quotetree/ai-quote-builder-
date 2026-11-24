import type { createClient } from "@/lib/supabase/client";
import { saveClientAccount } from "@/lib/clients/savedClients";
import { DEFAULT_STAGES } from "@/lib/crm/constants";

type SupabaseBrowserClient = ReturnType<typeof createClient>;

/** Matches the generated `name_key` column: lower(btrim(name)). */
function nameKey(value: string): string {
  return value.trim().toLowerCase();
}

/** Looks up (or creates) the saved contact and returns its id. Null when no name was given. */
async function findOrCreateContact(
  supabase: SupabaseBrowserClient,
  organizationId: string,
  name: string,
  accountId: string | null
): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const { error: upsertError } = await supabase
    .from("client_contacts")
    .upsert(
      { organization_id: organizationId, account_id: accountId, name: trimmed },
      { onConflict: "organization_id,account_key,name_key", ignoreDuplicates: true }
    );
  if (upsertError) throw upsertError;

  let query = supabase
    .from("client_contacts")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("name_key", nameKey(trimmed));
  query = accountId ? query.eq("account_id", accountId) : query.is("account_id", null);
  const { data, error } = await query.limit(1).maybeSingle();
  if (error) throw error;
  return (data?.id as string | undefined) ?? null;
}

/** The stage new projects start in: the first "open" stage, seeding the defaults if the org has none. */
async function entryStage(
  supabase: SupabaseBrowserClient,
  organizationId: string
): Promise<{ id: string; probability: number } | null> {
  const load = async () => {
    const { data, error } = await supabase
      .from("crm_stages")
      .select("id, probability, kind, position")
      .eq("organization_id", organizationId)
      .order("position", { ascending: true });
    if (error) throw error;
    return data ?? [];
  };

  let stages = await load();
  if (stages.length === 0) {
    const { error } = await supabase.from("crm_stages").upsert(
      DEFAULT_STAGES.map((s, i) => ({
        organization_id: organizationId,
        name: s.name,
        probability: s.probability,
        kind: s.kind,
        position: i,
      })),
      { onConflict: "organization_id,name_key", ignoreDuplicates: true }
    );
    if (error) throw error;
    stages = await load();
  }
  const stage = stages.find((s) => s.kind === "open") ?? stages[0];
  return stage ? { id: stage.id as string, probability: Number(stage.probability) || 0 } : null;
}

/**
 * Called after a project is created from the Create Project sheet.
 *
 * 1. Saves the client company / contact (so they appear as suggestions).
 * 2. Creates the matching CRM project, linked to the real project via `project_id`,
 *    and to the account / contact when they were entered. Anything left blank stays
 *    empty (shown as "NA" in the CRM) until the user fills it in.
 *
 * Never throws: a CRM problem (e.g. the CRM migration isn't applied yet) must not
 * block creating a project. The calling code treats this as fire-and-forget.
 */
export async function syncProjectToCrm(
  supabase: SupabaseBrowserClient,
  params: {
    organizationId: string;
    userId: string;
    projectId: string;
    projectName: string;
    clientCompany?: string;
    clientName?: string;
  }
): Promise<void> {
  const { organizationId, userId, projectId, projectName, clientCompany, clientName } = params;

  let accountId: string | null = null;
  let contactId: string | null = null;
  try {
    accountId = clientCompany?.trim() ? await saveClientAccount(supabase, organizationId, clientCompany) : null;
    contactId = clientName?.trim() ? await findOrCreateContact(supabase, organizationId, clientName, accountId) : null;
  } catch (err) {
    console.warn("[syncProjectToCrm] could not save client account/contact:", err);
  }

  try {
    // Already synced (e.g. the project was created from the CRM itself).
    const { data: existing, error: existingError } = await supabase
      .from("crm_opportunities")
      .select("id")
      .eq("project_id", projectId)
      .limit(1);
    if (existingError) throw existingError;
    if (existing && existing.length > 0) return;

    const stage = await entryStage(supabase, organizationId);

    const { data: last } = stage
      ? await supabase
          .from("crm_opportunities")
          .select("position")
          .eq("organization_id", organizationId)
          .eq("stage_id", stage.id)
          .order("position", { ascending: false })
          .limit(1)
      : { data: null };
    const position = last && last.length > 0 ? Number(last[0].position) + 1 : 1;

    const { error } = await supabase.from("crm_opportunities").insert({
      organization_id: organizationId,
      name: projectName.trim(),
      account_id: accountId,
      contact_id: contactId,
      stage_id: stage?.id ?? null,
      probability: stage?.probability ?? null,
      status: "open",
      amount: 0,
      owner_id: userId,
      created_by: userId,
      project_id: projectId,
      position,
    });
    if (error) throw error;
  } catch (err) {
    console.warn("[syncProjectToCrm] could not create the CRM project:", err);
  }
}

/**
 * Keeps the CRM project's name in step when its quote-folder project is renamed.
 * Never throws; a CRM problem must not block renaming a project.
 */
export async function renameCrmProject(
  supabase: SupabaseBrowserClient,
  projectId: string,
  projectName: string
): Promise<void> {
  try {
    const name = projectName.trim();
    if (!name) return;
    const { error } = await supabase.from("crm_opportunities").update({ name }).eq("project_id", projectId);
    if (error) throw error;
  } catch (err) {
    console.warn("[renameCrmProject] could not rename the CRM project:", err);
  }
}

/**
 * Removes the CRM project (and, via cascade, its activity) when its quote-folder project is deleted.
 * Never throws; a CRM problem must not block deleting a project.
 */
export async function deleteCrmProject(supabase: SupabaseBrowserClient, projectId: string): Promise<void> {
  try {
    const { error } = await supabase.from("crm_opportunities").delete().eq("project_id", projectId);
    if (error) throw error;
  } catch (err) {
    console.warn("[deleteCrmProject] could not delete the CRM project:", err);
  }
}
