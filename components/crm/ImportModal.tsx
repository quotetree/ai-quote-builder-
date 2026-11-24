"use client";

import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Download, FileUp } from "lucide-react";
import toast from "react-hot-toast";
import { useCrm } from "@/components/crm/CrmProvider";
import { CrmModal, btnPrimary, btnSecondary } from "@/components/crm/ui";
import {
  parseAccountRows,
  parseContactRows,
  type ImportKind,
} from "@/lib/crm/importParser";

const TEMPLATES: Record<ImportKind, string> = {
  accounts: "Account Name,Website,Industry,Phone,Address,Type,Source,Notes\nAcme Corp,https://acme.com,Manufacturing,555-0100,\"1 Main St, Springfield\",customer,Referral,Great client\n",
  contacts: "First Name,Last Name,Title,Account,Email,Phone,Mobile,Role,Source,Notes\nJane,Smith,Facilities Manager,Acme Corp,jane@acme.com,555-0101,555-0102,decision_maker,Referral,\n",
};

export default function ImportModal({
  onClose,
  initialKind = "accounts",
}: {
  onClose: () => void;
  initialKind?: ImportKind;
}) {
  const { importAccounts, importContacts } = useCrm();
  const [kind, setKind] = useState<ImportKind>(initialKind);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    if (rows.length === 0) return null;
    return kind === "accounts" ? parseAccountRows(rows) : parseContactRows(rows);
  }, [rows, kind]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setParseError(null);
    setFileName(file.name);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        if (result.errors.length > 0 && result.data.length === 0) {
          setParseError("That file couldn't be read as a CSV.");
          setRows([]);
          return;
        }
        setRows(result.data);
      },
      error: () => {
        setParseError("That file couldn't be read as a CSV.");
        setRows([]);
      },
    });
  };

  const downloadTemplate = () => {
    const blob = new Blob([TEMPLATES[kind]], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quotetree-${kind}-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (!parsed || parsed.records.length === 0) return;
    setImporting(true);
    try {
      if (kind === "accounts") {
        const result = await importAccounts(parseAccountRows(rows).records);
        toast.success(
          `Imported ${result.created} account${result.created === 1 ? "" : "s"}` +
            (result.existing ? ` (${result.existing} already existed)` : "")
        );
      } else {
        const result = await importContacts(parseContactRows(rows).records);
        toast.success(
          `Imported ${result.created} contact${result.created === 1 ? "" : "s"}` +
            (result.accountsCreated ? `, created ${result.accountsCreated} new account${result.accountsCreated === 1 ? "" : "s"}` : "") +
            (result.existing ? ` (${result.existing} already existed)` : "")
        );
      }
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const previewColumns =
    kind === "accounts"
      ? ["name", "industry", "phone", "website"]
      : ["name", "title", "account_name", "email"];

  return (
    <CrmModal
      title="Import to CRM"
      onClose={onClose}
      maxWidth="max-w-2xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={importing || !parsed || parsed.records.length === 0}
            className={btnPrimary}
          >
            {importing
              ? "Importing…"
              : parsed && parsed.records.length > 0
                ? `Import ${parsed.records.length} ${kind === "accounts" ? "account" : "contact"}${parsed.records.length === 1 ? "" : "s"}`
                : "Import"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden text-sm">
          {(["accounts", "contacts"] as ImportKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`px-4 py-1.5 font-medium transition-colors ${
                kind === k ? "bg-gray-900 text-white" : "bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {k === "accounts" ? "Accounts" : "Contacts"}
            </button>
          ))}
        </div>

        <div
          className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-green-600 transition-colors cursor-pointer"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFile(e.dataTransfer.files?.[0]);
          }}
        >
          <FileUp className="mx-auto text-gray-400 mb-2" size={26} />
          <p className="text-sm font-medium text-gray-700">{fileName || "Choose a CSV file or drop it here"}</p>
          <p className="text-xs text-gray-400 mt-1">
            {kind === "accounts"
              ? "Columns: Account Name, Website, Industry, Phone, Address, Type, Source, Notes"
              : "Columns: First Name, Last Name, Title, Account, Email, Phone, Mobile, Role, Source, Notes"}
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
        </div>

        <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1.5 text-sm text-green-700 hover:underline">
          <Download size={14} />
          Download {kind} CSV template
        </button>

        {parseError && <p className="text-sm text-red-600">{parseError}</p>}

        {parsed && (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-gray-50 text-sm text-gray-700 border-b border-gray-200">
              <strong>{parsed.records.length}</strong> ready to import
              {parsed.skipped > 0 && <span className="text-amber-600"> · {parsed.skipped} skipped (no name)</span>}
              {kind === "contacts" && (
                <span className="text-gray-400"> · contacts are linked to accounts by name, and missing accounts are created</span>
              )}
            </div>
            {parsed.records.length === 0 ? (
              <p className="px-3 py-4 text-sm text-gray-500">
                No usable rows found. Make sure the file has a header row with a name column.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 uppercase">
                      {previewColumns.map((c) => (
                        <th key={c} className="px-3 py-2 font-medium">
                          {c === "account_name" ? "account" : c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.records.slice(0, 5).map((r, i) => (
                      <tr key={i} className="border-t border-gray-100">
                        {previewColumns.map((c) => (
                          <td key={c} className="px-3 py-1.5 text-gray-700 truncate max-w-[180px]">
                            {String((r as unknown as Record<string, unknown>)[c] ?? "") || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsed.records.length > 5 && (
                  <p className="px-3 py-2 text-xs text-gray-400 border-t border-gray-100">
                    …and {parsed.records.length - 5} more
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </CrmModal>
  );
}
