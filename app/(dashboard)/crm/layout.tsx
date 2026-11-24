import { CrmProvider } from "@/components/crm/CrmProvider";
import CrmGate from "@/components/crm/CrmGate";
import { PageShell } from "@/components/crm/ui";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <CrmProvider>
      <PageShell>
        <CrmGate>{children}</CrmGate>
      </PageShell>
    </CrmProvider>
  );
}
