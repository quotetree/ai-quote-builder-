"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { Pill } from "@/components/crm/ui";
import { ACCOUNT_TYPES, contactDisplayName, formatDate, formatMoney, labelFor } from "@/lib/crm/constants";
import type { CrmAccount, CrmContact, CrmOpportunity } from "@/types/crm";

const PAGE_SIZE = 25;

function usePaged<T>(rows: T[]) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  // Filtering or deleting can leave the current page out of range.
  useEffect(() => {
    if (page > pageCount - 1) setPage(pageCount - 1);
  }, [page, pageCount]);
  const visible = useMemo(() => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [rows, page]);
  return { page, setPage, pageCount, visible, total: rows.length };
}

function Pager({
  page,
  pageCount,
  total,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  return (
    <div className="flex items-center justify-between px-4 py-2.5 border-t border-gray-200 text-sm text-gray-500">
      <span>
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
          aria-label="Previous page"
          className="p-1.5 rounded-md hover:bg-gray-100 disabled:opacity-30"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="px-2">
          Page {page + 1} of {pageCount}
        </span>
        <button
          type="button"
          disabled={page >= pageCount - 1}
          onClick={() => onPage(page + 1)}
          aria-label="Next page"
          className="p-1.5 rounded-md hover:bg-gray-100 disabled:opacity-30"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

function TableShell({
  headers,
  empty,
  isEmpty,
  children,
  pager,
}: {
  headers: string[];
  empty: string;
  isEmpty: boolean;
  children: React.ReactNode;
  pager: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
              {headers.map((h) => (
                <th key={h} className="px-4 py-2.5 whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">{children}</tbody>
        </table>
      </div>
      {isEmpty && <p className="px-4 py-10 text-center text-sm text-gray-400">{empty}</p>}
      {!isEmpty && pager}
    </div>
  );
}

const rowClass = "hover:bg-green-50/50 cursor-pointer transition-colors";
const cell = "px-4 py-2.5 text-gray-600 whitespace-nowrap max-w-[220px] truncate";

export function OpportunityTable({ rows }: { rows: CrmOpportunity[] }) {
  const router = useRouter();
  const { accountById, contactById, stageById, ownerName } = useCrm();
  const { page, setPage, pageCount, visible, total } = usePaged(rows);

  return (
    <TableShell
      headers={["Opportunity", "Account", "Contact", "Stage", "Amount", "Close date", "Owner"]}
      isEmpty={rows.length === 0}
      empty="No opportunities match. Create one with “New Opportunity”."
      pager={<Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />}
    >
      {visible.map((o) => {
        const stage = stageById(o.stage_id);
        const contact = contactById(o.contact_id);
        return (
          <tr key={o.id} className={rowClass} onClick={() => router.push(`/crm/opportunities/${o.id}`)}>
            <td className={`${cell} font-medium text-gray-900`}>
              <Link href={`/crm/opportunities/${o.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                {o.name}
              </Link>
            </td>
            <td className={cell}>{accountById(o.account_id)?.name ?? "—"}</td>
            <td className={cell}>{contact ? contactDisplayName(contact) : "—"}</td>
            <td className={cell}>
              {stage ? <Pill tone={stage.kind === "won" ? "green" : stage.kind === "lost" ? "red" : "gray"}>{stage.name}</Pill> : "—"}
            </td>
            <td className={`${cell} text-gray-900`}>{formatMoney(o.amount)}</td>
            <td className={cell}>{formatDate(o.close_date)}</td>
            <td className={cell}>{ownerName(o.owner_id)}</td>
          </tr>
        );
      })}
    </TableShell>
  );
}

export function AccountTable({ rows }: { rows: CrmAccount[] }) {
  const router = useRouter();
  const { contacts, opportunities, ownerName } = useCrm();
  const { page, setPage, pageCount, visible, total } = usePaged(rows);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    const o = new Map<string, number>();
    for (const contact of contacts) if (contact.account_id) c.set(contact.account_id, (c.get(contact.account_id) ?? 0) + 1);
    for (const opp of opportunities) if (opp.account_id) o.set(opp.account_id, (o.get(opp.account_id) ?? 0) + 1);
    return { contacts: c, opportunities: o };
  }, [contacts, opportunities]);

  return (
    <TableShell
      headers={["Account", "Type", "Industry", "Phone", "Contacts", "Opportunities", "Owner"]}
      isEmpty={rows.length === 0}
      empty="No accounts match. Create one with “New Account” or use Import."
      pager={<Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />}
    >
      {visible.map((a) => (
        <tr key={a.id} className={rowClass} onClick={() => router.push(`/crm/accounts/${a.id}`)}>
          <td className={`${cell} font-medium text-gray-900`}>
            <Link href={`/crm/accounts/${a.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
              {a.name}
            </Link>
          </td>
          <td className={cell}>{labelFor(ACCOUNT_TYPES, a.type) || "—"}</td>
          <td className={cell}>{a.industry || "—"}</td>
          <td className={cell}>{a.phone || "—"}</td>
          <td className={cell}>{counts.contacts.get(a.id) ?? 0}</td>
          <td className={cell}>{counts.opportunities.get(a.id) ?? 0}</td>
          <td className={cell}>{ownerName(a.owner_id)}</td>
        </tr>
      ))}
    </TableShell>
  );
}

export function ContactTable({ rows }: { rows: CrmContact[] }) {
  const router = useRouter();
  const { accountById, ownerName } = useCrm();
  const { page, setPage, pageCount, visible, total } = usePaged(rows);

  return (
    <TableShell
      headers={["Contact", "Title", "Account", "Email", "Phone", "Owner"]}
      isEmpty={rows.length === 0}
      empty="No contacts match. Create one with “New Contact” or use Import."
      pager={<Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />}
    >
      {visible.map((c) => (
        <tr key={c.id} className={rowClass} onClick={() => router.push(`/crm/contacts/${c.id}`)}>
          <td className={`${cell} font-medium text-gray-900`}>
            <Link href={`/crm/contacts/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
              {contactDisplayName(c)}
            </Link>
          </td>
          <td className={cell}>{c.title || "—"}</td>
          <td className={cell}>{accountById(c.account_id)?.name ?? "—"}</td>
          <td className={cell}>{c.email || "—"}</td>
          <td className={cell}>{c.phone || c.mobile || "—"}</td>
          <td className={cell}>{ownerName(c.owner_id)}</td>
        </tr>
      ))}
    </TableShell>
  );
}
