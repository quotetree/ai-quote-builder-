"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ChevronLeft, ChevronRight, Contact, Target } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { Avatar, EmptyState, Pill, btnIcon, surface } from "@/components/crm/ui";
import { ForecastPill } from "@/components/crm/ForecastBits";
import { ACCOUNT_TYPES, contactDisplayName, formatDate, formatMoney, labelFor } from "@/lib/crm/constants";
import { isPastDue } from "@/lib/crm/forecast";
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
    <div className="flex items-center justify-between h-10 px-3 border-t border-gray-200 text-xs text-gray-500">
      <span>
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
          aria-label="Previous page"
          className={`${btnIcon} !h-7 !w-7 disabled:opacity-30`}
        >
          <ChevronLeft size={15} />
        </button>
        <span className="px-1 tabular-nums">
          {page + 1} / {pageCount}
        </span>
        <button
          type="button"
          disabled={page >= pageCount - 1}
          onClick={() => onPage(page + 1)}
          aria-label="Next page"
          className={`${btnIcon} !h-7 !w-7 disabled:opacity-30`}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

interface Column {
  label: string;
  align?: "right";
  className?: string;
}

function TableShell({
  columns,
  empty,
  isEmpty,
  children,
  pager,
}: {
  columns: Column[];
  empty: { icon: typeof Target; title: string; description: string };
  isEmpty: boolean;
  children: React.ReactNode;
  pager: React.ReactNode;
}) {
  return (
    <div className={`${surface.card} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="h-9 bg-gray-50 border-b border-gray-200 text-left text-[11px] font-medium uppercase tracking-wide text-gray-500">
              {columns.map((c) => (
                <th
                  key={c.label}
                  className={`px-3 first:pl-4 last:pr-4 whitespace-nowrap font-medium ${c.align === "right" ? "text-right" : ""} ${c.className ?? ""}`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">{children}</tbody>
        </table>
      </div>
      {isEmpty && <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />}
      {!isEmpty && pager}
    </div>
  );
}

const rowClass = "h-10 hover:bg-gray-50 cursor-pointer transition-colors";
const cell = "px-3 first:pl-4 last:pr-4 text-gray-600 whitespace-nowrap max-w-[220px] truncate";
const nameCell = `${cell} text-gray-900 font-medium`;
const muted = <span className="text-gray-300">—</span>;
const na = <span className="text-gray-400">NA</span>;

function OwnerCell({ id }: { id: string | null }) {
  const { ownerName } = useCrm();
  if (!id) return <span className="text-gray-400">Unassigned</span>;
  const name = ownerName(id);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Avatar name={name} size={18} />
      <span className="truncate">{name}</span>
    </span>
  );
}

export function OpportunityTable({ rows }: { rows: CrmOpportunity[] }) {
  const router = useRouter();
  const { accountById, contactById, stageById } = useCrm();
  const { page, setPage, pageCount, visible, total } = usePaged(rows);

  return (
    <TableShell
      columns={[
        { label: "Project" },
        { label: "Account" },
        { label: "Contact" },
        { label: "Stage" },
        { label: "Forecast" },
        { label: "Amount", align: "right" },
        { label: "Forecast date" },
        { label: "Owner" },
      ]}
      isEmpty={rows.length === 0}
      empty={{ icon: Target, title: "No projects found", description: "Adjust your filters or create a new project." }}
      pager={<Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />}
    >
      {visible.map((o) => {
        const stage = stageById(o.stage_id);
        const contact = contactById(o.contact_id);
        return (
          <tr key={o.id} className={rowClass} onClick={() => router.push(`/crm/projects/${o.id}`)}>
            <td className={nameCell}>
              <Link href={`/crm/projects/${o.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                {o.name}
              </Link>
            </td>
            <td className={cell}>{accountById(o.account_id)?.name ?? na}</td>
            <td className={cell}>{contact ? contactDisplayName(contact) : na}</td>
            <td className={cell}>
              {stage ? (
                <Pill tone={stage.kind === "won" ? "green" : stage.kind === "lost" ? "red" : "gray"}>{stage.name}</Pill>
              ) : (
                muted
              )}
            </td>
            <td className={cell}>
              <ForecastPill category={o.forecast_category} />
            </td>
            <td className={`${cell} text-right text-gray-900 tabular-nums`}>{formatMoney(o.amount)}</td>
            <td className={cell}>
              {o.close_date ? (
                <span className={isPastDue(o) ? "text-red-600 font-medium" : undefined} title={isPastDue(o) ? "Past the forecast date" : undefined}>
                  {formatDate(o.close_date)}
                </span>
              ) : (
                muted
              )}
            </td>
            <td className={cell}>
              <OwnerCell id={o.owner_id} />
            </td>
          </tr>
        );
      })}
    </TableShell>
  );
}

export function AccountTable({ rows }: { rows: CrmAccount[] }) {
  const router = useRouter();
  const { contacts, opportunities } = useCrm();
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
      columns={[
        { label: "Account" },
        { label: "Type" },
        { label: "Industry" },
        { label: "Phone" },
        { label: "Contacts", align: "right" },
        { label: "Projects", align: "right" },
        { label: "Owner" },
      ]}
      isEmpty={rows.length === 0}
      empty={{ icon: Building2, title: "No accounts found", description: "Create an account or import a CSV to get started." }}
      pager={<Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />}
    >
      {visible.map((a) => (
        <tr key={a.id} className={rowClass} onClick={() => router.push(`/crm/accounts/${a.id}`)}>
          <td className={nameCell}>
            <Link href={`/crm/accounts/${a.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
              {a.name}
            </Link>
          </td>
          <td className={cell}>{labelFor(ACCOUNT_TYPES, a.type) || muted}</td>
          <td className={cell}>{a.industry || muted}</td>
          <td className={cell}>{a.phone || muted}</td>
          <td className={`${cell} text-right tabular-nums`}>{counts.contacts.get(a.id) ?? 0}</td>
          <td className={`${cell} text-right tabular-nums`}>{counts.opportunities.get(a.id) ?? 0}</td>
          <td className={cell}>
            <OwnerCell id={a.owner_id} />
          </td>
        </tr>
      ))}
    </TableShell>
  );
}

export function ContactTable({ rows }: { rows: CrmContact[] }) {
  const router = useRouter();
  const { accountById } = useCrm();
  const { page, setPage, pageCount, visible, total } = usePaged(rows);

  return (
    <TableShell
      columns={[
        { label: "Contact" },
        { label: "Title" },
        { label: "Account" },
        { label: "Email" },
        { label: "Phone" },
        { label: "Owner" },
      ]}
      isEmpty={rows.length === 0}
      empty={{ icon: Contact, title: "No contacts found", description: "Create a contact or import a CSV to get started." }}
      pager={<Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />}
    >
      {visible.map((c) => (
        <tr key={c.id} className={rowClass} onClick={() => router.push(`/crm/contacts/${c.id}`)}>
          <td className={nameCell}>
            <Link href={`/crm/contacts/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
              {contactDisplayName(c)}
            </Link>
          </td>
          <td className={cell}>{c.title || muted}</td>
          <td className={cell}>{accountById(c.account_id)?.name ?? na}</td>
          <td className={cell}>{c.email || muted}</td>
          <td className={cell}>{c.phone || c.mobile || muted}</td>
          <td className={cell}>
            <OwnerCell id={c.owner_id} />
          </td>
        </tr>
      ))}
    </TableShell>
  );
}
