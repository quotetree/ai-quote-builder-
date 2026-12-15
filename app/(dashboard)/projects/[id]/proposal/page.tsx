import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PROPOSAL_BUILDER_UI_ENABLED } from "@/lib/features/proposalBuilderUi";
import ProjectProposals from "@/components/proposal-template/ProjectProposals";

export default async function ProjectProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!PROPOSAL_BUILDER_UI_ENABLED) redirect(`/projects/${id}`);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/signin");
  const { data: project } = await supabase.from("projects")
    .select("id, project_name").eq("id", id).single();
  if (!project) redirect("/dashboard");

  return (
    <ProjectProposals
      key={project.id}
      projectId={project.id}
      projectName={project.project_name}
      userId={user.id}
    />
  );
}
