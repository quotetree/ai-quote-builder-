"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** One distinct customer (company + contact) seen on an existing project. */
export interface ClientSuggestion {
  company: string;
  name: string;
  /** Most recent installation address used for this customer. */
  address: string;
}

interface ProjectDetailsRow {
  client_name: string | null;
  client_company: string | null;
  installation_address: string | null;
  sender_name: string | null;
  sender_company: string | null;
}

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function distinct(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const key = v.toLowerCase();
    if (!v || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/**
 * Loads customers already used on this organization's projects so the Create
 * Project sheet can offer "select an existing customer / client name".
 * RLS scopes the query to the signed-in user's organization.
 *
 * Fails soft: if the columns don't exist yet (migration not applied) or the
 * query errors, suggestions are simply empty and the sheet still works.
 */
export function useClientSuggestions() {
  const [rows, setRows] = useState<ProjectDetailsRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const supabase = createClient();

    (async () => {
      try {
        const { data, error } = await supabase
          .from("projects")
          .select("client_name, client_company, installation_address, sender_name, sender_company")
          .neq("status", "deleted")
          .order("updated_at", { ascending: false })
          .limit(1000);

        if (error) throw error;
        if (mounted) setRows((data ?? []) as ProjectDetailsRow[]);
      } catch (err) {
        console.warn("[useClientSuggestions] could not load existing customers:", err);
        if (mounted) setRows([]);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  return useMemo(() => {
    // Rows arrive newest-first, so the first row per customer holds the latest address.
    const byKey = new Map<string, ClientSuggestion>();
    for (const row of rows) {
      const company = clean(row.client_company);
      const name = clean(row.client_name);
      if (!company && !name) continue;
      const key = `${company.toLowerCase()}|${name.toLowerCase()}`;
      if (!byKey.has(key)) {
        byKey.set(key, { company, name, address: clean(row.installation_address) });
      }
    }

    return {
      loading,
      clients: Array.from(byKey.values()),
      addresses: distinct(rows.map((r) => clean(r.installation_address))),
      senderNames: distinct(rows.map((r) => clean(r.sender_name))),
      senderCompanies: distinct(rows.map((r) => clean(r.sender_company))),
    };
  }, [rows, loading]);
}
