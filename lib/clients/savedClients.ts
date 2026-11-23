import type { createClient } from "@/lib/supabase/client";

type SupabaseBrowserClient = ReturnType<typeof createClient>;

/** Matches the generated `name_key` column: lower(btrim(name)). */
function nameKey(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Saves a client account (company) for the organization if it isn't saved yet,
 * and returns its id. Case- and whitespace-insensitive, so "Acme" and " acme "
 * are the same account. Returns null if the name is blank or saving fails.
 */
export async function saveClientAccount(
  supabase: SupabaseBrowserClient,
  organizationId: string,
  name: string
): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const { error: upsertError } = await supabase
    .from("client_accounts")
    .upsert(
      { organization_id: organizationId, name: trimmed },
      { onConflict: "organization_id,name_key", ignoreDuplicates: true }
    );
  if (upsertError) throw upsertError;

  // ignoreDuplicates returns no row for an existing account, so look the id up.
  const { data, error } = await supabase
    .from("client_accounts")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("name_key", nameKey(trimmed))
    .maybeSingle();
  if (error) throw error;
  return (data?.id as string | undefined) ?? null;
}

/**
 * Saves a client contact (person) for the organization, optionally attached to an
 * account. No-op if that contact is already saved under the same account.
 */
export async function saveClientContact(
  supabase: SupabaseBrowserClient,
  organizationId: string,
  name: string,
  accountId: string | null
): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;

  const { error } = await supabase
    .from("client_contacts")
    .upsert(
      { organization_id: organizationId, account_id: accountId, name: trimmed },
      { onConflict: "organization_id,account_key,name_key", ignoreDuplicates: true }
    );
  if (error) throw error;
}

/**
 * Auto-saves whatever the user entered as a client company and/or client name.
 * Failure is swallowed (logged) so it can never block creating a project.
 */
export async function saveClientDetails(
  supabase: SupabaseBrowserClient,
  organizationId: string,
  details: { company?: string; name?: string }
): Promise<void> {
  try {
    const accountId = details.company?.trim()
      ? await saveClientAccount(supabase, organizationId, details.company)
      : null;
    if (details.name?.trim()) {
      await saveClientContact(supabase, organizationId, details.name, accountId);
    }
  } catch (err) {
    console.warn("[saveClientDetails] could not save client account/contact:", err);
  }
}
