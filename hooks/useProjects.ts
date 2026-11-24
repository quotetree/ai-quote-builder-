import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { Project } from "@/types/database";
import type { ProjectClientDetails, ProjectDetailKey } from "@/lib/proposal/standardFields";
import { syncProjectToCrm, renameCrmProject, deleteCrmProject } from "@/lib/crm/projectSync";

type FetchProjectsOptions = {
  silent?: boolean;
};

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    fetchProjects();
  }, []);

  async function fetchProjects(options?: FetchProjectsOptions) {
    const shouldShowLoading = !options?.silent;

    try {
      if (shouldShowLoading) {
        setLoading(true);
      }

      const pageSize = 1000;
      const rows: Project[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("projects")
          .select("*")
          .eq("status", "active")
          .order("updated_at", { ascending: false })
          .range(from, from + pageSize - 1);

        if (error) throw error;
        if (!data?.length) break;
        rows.push(...data);
        if (data.length < pageSize) break;
      }

      setProjects(rows);
    } catch (err: any) {
      setError(err.message);
    } finally {
      if (shouldShowLoading) {
        setLoading(false);
      }
    }
  }

  async function createProject(
    name: string,
    families: string[],
    details?: Partial<ProjectClientDetails>
  ) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // Get user's organization_id from their membership
      const { data: membership, error: membershipError } = await supabase
        .from("organization_memberships")
        .select("organization_id")
        .eq("user_id", user.id)
        .single();

      if (membershipError || !membership) {
        throw new Error("Organization membership not found. Please refresh and try again.");
      }

      // Only send client/sender/installation columns the user actually filled in,
      // so projects created without them behave exactly as before.
      const detailColumns: Partial<ProjectClientDetails> = {};
      for (const key of Object.keys(details ?? {}) as ProjectDetailKey[]) {
        const value = details?.[key]?.trim();
        if (value) detailColumns[key] = value;
      }

      const { data, error } = await supabase
        .from("projects")
        .insert({
          user_id: user.id,
          organization_id: membership.organization_id,
          project_name: name,
          product_families: families,
          ...detailColumns,
        })
        .select()
        .single();

      if (error) throw error;
      if (data) {
        setProjects((prev) => [data, ...prev]);
        // Auto-save the client company / contact (for suggestions next time) and add the
        // project to the CRM, linked to that account / contact when they were entered.
        // Fire-and-forget: syncProjectToCrm never throws and must not delay project creation.
        void syncProjectToCrm(supabase, {
          organizationId: membership.organization_id,
          userId: user.id,
          projectId: data.id,
          projectName: data.project_name ?? name,
          clientCompany: detailColumns.client_company,
          clientName: detailColumns.client_name,
        });
      }
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }

  async function updateProject(id: string, name: string) {
    try {
      const { data, error } = await supabase
        .from("projects")
        .update({ project_name: name })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      if (data) {
        setProjects((prev) => prev.map((p) => (p.id === id ? data : p)));
        // Carry the rename over to the linked CRM project (fire-and-forget, never throws).
        void renameCrmProject(supabase, id, data.project_name ?? name);
      }
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }

  async function deleteProject(id: string) {
    try {
      const { error } = await supabase
        .from("projects")
        .update({ status: "deleted" })
        .eq("id", id);

      if (error) throw error;
      setProjects((prev) => prev.filter((p) => p.id !== id));
      // Remove the linked CRM project too (fire-and-forget, never throws).
      void deleteCrmProject(supabase, id);
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }

  return {
    projects,
    loading,
    error,
    fetchProjects,
    createProject,
    updateProject,
    deleteProject,
  };
}

