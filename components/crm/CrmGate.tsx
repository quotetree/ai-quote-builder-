"use client";

import { AlertTriangle, Database, Loader2 } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { btnPrimary, btnSecondary } from "@/components/crm/ui";

/**
 * Wraps every CRM page: shows a spinner while loading, a setup card when the CRM
 * migration hasn't been applied, or an error card with retry.
 */
export default function CrmGate({ children }: { children: React.ReactNode }) {
  const { loading, setupNeeded, loadError, refresh } = useCrm();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32 text-gray-400">
        <Loader2 className="animate-spin mr-2" size={20} />
        Loading your CRM…
      </div>
    );
  }

  if (setupNeeded) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-6 bg-white border border-amber-200 rounded-xl shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <span className="p-2 bg-amber-50 rounded-lg text-amber-600">
            <Database size={20} />
          </span>
          <h1 className="text-lg font-semibold text-gray-900">One-time CRM setup needed</h1>
        </div>
        <p className="text-sm text-gray-600 mb-3">
          The CRM tables haven&apos;t been added to your database yet. Run this migration once in the Supabase SQL
          editor (or with <code className="px-1 bg-gray-100 rounded">supabase db push</code>), then reload:
        </p>
        <code className="block px-3 py-2 mb-4 text-xs bg-gray-50 border border-gray-200 rounded-lg text-gray-800 break-all">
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
      <div className="max-w-xl mx-auto mt-16 p-6 bg-white border border-red-200 rounded-xl shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <span className="p-2 bg-red-50 rounded-lg text-red-600">
            <AlertTriangle size={20} />
          </span>
          <h1 className="text-lg font-semibold text-gray-900">Couldn&apos;t load your CRM</h1>
        </div>
        <p className="text-sm text-gray-600 mb-4">{loadError}</p>
        <button onClick={() => void refresh()} className={btnSecondary}>
          Try again
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
