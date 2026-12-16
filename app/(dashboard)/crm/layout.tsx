import CrmNavigation from "@/components/crm/CrmNavigation";
import { CrmProvider } from "@/components/crm/CrmProvider";
import CrmGate from "@/components/crm/CrmGate";
import { PageShell } from "@/components/crm/ui";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <CrmProvider>
      <PageShell>
        <CrmGate><CrmNavigation />{children}</CrmGate>
      </PageShell>
    </CrmProvider>
  );
}
