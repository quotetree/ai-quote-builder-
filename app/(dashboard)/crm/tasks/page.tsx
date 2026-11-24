import TasksView from "@/components/crm/tasks";
import { Breadcrumbs, text } from "@/components/crm/ui";

export default function CrmTasksPage() {
  return (
    <>
      <header className="mb-4">
        <Breadcrumbs items={[{ label: "CRM", href: "/crm" }, { label: "Tasks" }]} />
        <h1 className={text.pageTitle}>Tasks</h1>
        <p className={`${text.secondary} mt-0.5`}>Everything that&apos;s overdue, due today and coming up.</p>
      </header>
      <TasksView />
    </>
  );
}
