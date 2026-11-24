import { CrmProvider } from "@/components/crm/CrmProvider";
import CrmGate from "@/components/crm/CrmGate";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <CrmProvider>
      <CrmGate>{children}</CrmGate>
    </CrmProvider>
  );
}
