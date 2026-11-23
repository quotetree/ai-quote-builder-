"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { useOrganizationRole } from "@/hooks/useOrganizationRole";
import {
  saveClientAccount,
  saveClientContact,
} from "@/lib/clients/savedClients";

/** One distinct customer: an account (company) and/or contact (person). */
export interface ClientSuggestion {
  company: string;
  name: string;
  /** Most recent installation address used for this customer (from past projects). */
  address: string;
}

interface ProjectDetailsRow {
  client_name: string | null;
  client_company: string | null;
  installation_address: string | null;
  sender_name: string | null;
  sender_company: string | null;
}

interface SavedContact {
  name: string;
  company: string;
}

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function same(a: string, b: string): boolean {
  return clean(a).toLowerCase() === clean(b).toLowerCase();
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
 * Loads the saved client accounts (companies) and contacts (people) for the signed-in
 * user's organization, plus customers already used on past projects, so the Create
 * Project sheet can suggest them as the user types.
 *
 * Fails soft: if the tables/columns don't exist yet (migrations not applied) or a query
 * errors, that source is simply empty and the sheet still works.
 */
export function useClientSuggestions() {
  const supabase = useMemo(() => createClient(), []);
  const { organizationId } = useOrganizationRole();

  const [rows, setRows] = useState<ProjectDetailsRow[]>([]);
  const [savedAccounts, setSavedAccounts] = useState<string[]>([]);
  const [savedContacts, setSavedContacts] = useState<SavedContact[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const loadProjects = async () => {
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
        console.warn("[useClientSuggestions] could not load past project clients:", err);
      }
    };

    const loadAccounts = async () => {
      try {
        const { data, error } = await supabase
          .from("client_accounts")
          .select("name")
          .order("updated_at", { ascending: false })
          .limit(1000);
        if (error) throw error;
        if (mounted) setSavedAccounts(distinct((data ?? []).map((a) => clean(a.name as string))));
      } catch (err) {
        console.warn("[useClientSuggestions] could not load saved accounts:", err);
      }
    };

    const loadContacts = async () => {
      try {
        const { data, error } = await supabase
          .from("client_contacts")
          .select("name, client_accounts(name)")
          .order("updated_at", { ascending: false })
          .limit(1000);
        if (error) throw error;
        if (!mounted) return;
        setSavedContacts(
          (data ?? []).map((c) => {
            const account = c.client_accounts as { name?: string } | { name?: string }[] | null;
            const accountName = Array.isArray(account) ? account[0]?.name : account?.name;
            return { name: clean(c.name as string), company: clean(accountName) };
          })
        );
      } catch (err) {
        console.warn("[useClientSuggestions] could not load saved contacts:", err);
      }
    };

    Promise.all([loadProjects(), loadAccounts(), loadContacts()]).finally(() => {
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
    };
  }, [supabase]);

  /** Save a new account right away (the "Add new" row) and show it in suggestions. */
  const rememberAccount = useCallback(
    async (name: string) => {
      const trimmed = clean(name);
      if (!trimmed) return;
      setSavedAccounts((prev) => (prev.some((a) => same(a, trimmed)) ? prev : [trimmed, ...prev]));
      if (!organizationId) return;
      try {
        await saveClientAccount(supabase, organizationId, trimmed);
        toast.success(`Saved account "${trimmed}"`);
      } catch (err) {
        console.warn("[useClientSuggestions] could not save account:", err);
        toast.error("Couldn't save that account yet — it will still be added to this project.");
      }
    },
    [organizationId, supabase]
  );

  /** Save a new contact right away (the "Add new" row), under an account if one is given. */
  const rememberContact = useCallback(
    async (name: string, company: string) => {
      const trimmed = clean(name);
      const companyName = clean(company);
      if (!trimmed) return;
      setSavedContacts((prev) =>
        prev.some((c) => same(c.name, trimmed) && same(c.company, companyName))
          ? prev
          : [{ name: trimmed, company: companyName }, ...prev]
      );
      if (companyName) {
        setSavedAccounts((prev) => (prev.some((a) => same(a, companyName)) ? prev : [companyName, ...prev]));
      }
      if (!organizationId) return;
      try {
        const accountId = companyName ? await saveClientAccount(supabase, organizationId, companyName) : null;
        await saveClientContact(supabase, organizationId, trimmed, accountId);
        toast.success(`Saved contact "${trimmed}"`);
      } catch (err) {
        console.warn("[useClientSuggestions] could not save contact:", err);
        toast.error("Couldn't save that contact yet — it will still be added to this project.");
      }
    },
    [organizationId, supabase]
  );

  return useMemo(() => {
    // Past projects arrive newest-first, so the first row per customer holds the latest address.
    const addressByKey = new Map<string, string>();
    const projectPairs: ClientSuggestion[] = [];
    for (const row of rows) {
      const company = clean(row.client_company);
      const name = clean(row.client_name);
      if (!company && !name) continue;
      const key = `${company.toLowerCase()}|${name.toLowerCase()}`;
      if (!addressByKey.has(key)) {
        addressByKey.set(key, clean(row.installation_address));
        projectPairs.push({ company, name, address: clean(row.installation_address) });
      }
    }

    // Saved contacts first, then saved accounts that have no contact yet, then past-project
    // customers — de-duplicated by company + name.
    const byKey = new Map<string, ClientSuggestion>();
    const add = (company: string, name: string) => {
      const key = `${company.toLowerCase()}|${name.toLowerCase()}`;
      if (byKey.has(key)) return;
      byKey.set(key, { company, name, address: addressByKey.get(key) ?? "" });
    };
    for (const c of savedContacts) add(c.company, c.name);
    for (const account of savedAccounts) {
      const hasContact = savedContacts.some((c) => same(c.company, account));
      if (!hasContact) add(account, "");
    }
    for (const p of projectPairs) add(p.company, p.name);

    return {
      loading,
      clients: Array.from(byKey.values()),
      addresses: distinct(rows.map((r) => clean(r.installation_address))),
      senderNames: distinct(rows.map((r) => clean(r.sender_name))),
      senderCompanies: distinct(rows.map((r) => clean(r.sender_company))),
      rememberAccount,
      rememberContact,
    };
  }, [rows, savedAccounts, savedContacts, loading, rememberAccount, rememberContact]);
}
