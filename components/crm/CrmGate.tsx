"use client";

import { AlertTriangle, Database, Loader2 } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { btnPrimary, btnSecondary, surface, text } from "@/components/crm/ui";

/**
 * Wraps every CRM page: shows a spinner while loading, a setup card when the CRM
 * migration hasn't been applied, or an error card with retry.
 */
export default function CrmGate({ children }: { children: React.ReactNode }) {
  const { loading, setupNeeded, loadError, refresh } = useCrm();

  if (loading) {
    return (
      <div className={`flex items-center justify-center py-32 ${text.secondary}`}>
        <Loader2 className="animate-spin mr-2" size={16} />
        Loading CRM…
      </div>
    );
  }

  if (setupNeeded) {
    return (
      <div className={`max-w-md mx-auto mt-16 p-5 ${surface.card}`}>
        <div className="flex items-center gap-2.5 mb-2">
          <span className="p-1.5 bg-amber-50 rounded-md text-amber-600">
            <Database size={16} />
          </span>
          <h1 className={text.sectionTitle}>One-time CRM setup needed</h1>
        </div>
        <p className={`${text.secondary} mb-3`}>
          The CRM tables haven&apos;t been added to your database yet. Run this migration once in the Supabase SQL
          editor (or with <code className="px-1 bg-gray-100 rounded text-xs">supabase db push</code>), then reload:
        </p>
        <code className="block px-3 py-2 mb-4 text-xs bg-gray-50 border border-gray-200 rounded-md text-gray-800 break-all">
          supabase/migrations/20261124000000_create_crm.sql
        </code>
        <button onClick={() => void refresh()} className={btnPrimary}>
          I&apos;ve run it — check again
        </button>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={`max-w-md mx-auto mt-16 p-5 ${surface.card}`}>
        <div className="flex items-center gap-2.5 mb-2">
          <span className="p-1.5 bg-red-50 rounded-md text-red-600">
            <AlertTriangle size={16} />
          </span>
          <h1 className={text.sectionTitle}>Couldn&apos;t load your CRM</h1>
        </div>
        <p className={`${text.secondary} mb-4`}>{loadError}</p>
        <button onClick={() => void refresh()} className={btnSecondary}>
          Try again
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
