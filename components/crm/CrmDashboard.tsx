"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Kanban, List, Plus, Search, Settings2, Upload } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { AccountTable, ContactTable, OpportunityTable } from "@/components/crm/CrmLists";
import OpportunityKanban from "@/components/crm/OpportunityKanban";
import NewAccountModal from "@/components/crm/NewAccountModal";
import NewContactModal from "@/components/crm/NewContactModal";
import NewOpportunityModal from "@/components/crm/NewOpportunityModal";
import ManageStagesModal from "@/components/crm/ManageStagesModal";
import ImportModal from "@/components/crm/ImportModal";
import {
  Segmented,
  btnPrimary,
  btnSecondary,
  inputClass,
  selectClass,
  text,
} from "@/components/crm/ui";
import { contactDisplayName, formatMoney } from "@/lib/crm/constants";
import type { CrmLayout, CrmView } from "@/types/crm";

const VIEW_LABELS: Record<CrmView, string> = {
  opportunities: "Projects",
  accounts: "Accounts",
  contacts: "Contacts",
};

const NEW_LABELS: Record<CrmView, string> = {
  opportunities: "Project",
  accounts: "Account",
  contacts: "Contact",
};

const SORTS: Record<CrmView, { value: string; label: string }[]> = {
  opportunities: [
    { value: "newest", label: "Newest first" },
    { value: "amount", label: "Amount (high to low)" },
    { value: "close", label: "Close date (soonest)" },
    { value: "name", label: "Name (A–Z)" },
  ],
  accounts: [
    { value: "name", label: "Name (A–Z)" },
    { value: "newest", label: "Newest first" },
  ],
  contacts: [
    { value: "name", label: "Name (A–Z)" },
    { value: "newest", label: "Newest first" },
  ],
};

type ModalState =
  | null
  | { kind: "opportunity"; stageId?: string }
  | { kind: "account" }
  | { kind: "contact" }
  | { kind: "stages" }
  | { kind: "import" };

export default function CrmDashboard({ view = "opportunities" }: { view?: CrmView }) {
  const router = useRouter();
  const { accounts, contacts, opportunities, stages, accountById, contactById, stageById, ownerName, members, userId } =
    useCrm();

  const [layout, setLayout] = useState<CrmLayout>("kanban");
  const [search, setSearch] = useState("");
  const [owner, setOwner] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [modal, setModal] = useState<ModalState>(null);

  useEffect(() => {
    const savedLayout = localStorage.getItem("crm:layout") as CrmLayout | null;
    if (savedLayout === "list" || savedLayout === "kanban") setLayout(savedLayout);
  }, []);

  const changeLayout = (next: CrmLayout) => {
    setLayout(next);
    localStorage.setItem("crm:layout", next);
  };

  const q = search.trim().toLowerCase();
  const ownerOk = (ownerId: string | null) =>
    owner === "all" ? true : owner === "mine" ? ownerId === userId : ownerId === owner;

  const filteredOpportunities = useMemo(() => {
    const rows = opportunities.filter((o) => {
      if (!ownerOk(o.owner_id)) return false;
      if (stageFilter !== "all" && o.stage_id !== stageFilter) return false;
      if (!q) return true;
      const contact = contactById(o.contact_id);
      const haystack = `${o.name} ${accountById(o.account_id)?.name ?? ""} ${contact ? contactDisplayName(contact) : ""}`;
      return haystack.toLowerCase().includes(q);
    });
    return rows.sort((a, b) => {
      if (sort === "amount") return b.amount - a.amount;
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "close") {
        if (!a.close_date && !b.close_date) return 0;
        if (!a.close_date) return 1;
        if (!b.close_date) return -1;
        return a.close_date.localeCompare(b.close_date);
      }
      return b.created_at.localeCompare(a.created_at);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opportunities, owner, stageFilter, q, sort, userId, accountById, contactById]);

  const filteredAccounts = useMemo(() => {
    const rows = accounts.filter(
      (a) =>
        ownerOk(a.owner_id) &&
        (!q || `${a.name} ${a.industry ?? ""} ${a.phone ?? ""} ${a.website ?? ""}`.toLowerCase().includes(q))
    );
    return rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, owner, q, userId]);

  const filteredContacts = useMemo(() => {
    const rows = contacts.filter(
      (c) =>
        ownerOk(c.owner_id) &&
        (!q ||
          `${contactDisplayName(c)} ${c.title ?? ""} ${c.email ?? ""} ${c.phone ?? ""} ${accountById(c.account_id)?.name ?? ""}`
            .toLowerCase()
            .includes(q))
    );
    return rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts, owner, q, userId, accountById]);

  const openValue = useMemo(
    () =>
      filteredOpportunities
        .filter((o) => stageById(o.stage_id)?.kind === "open" || o.status === "open")
        .reduce((sum, o) => sum + o.amount, 0),
    [filteredOpportunities, stageById]
  );

  const count =
    view === "opportunities" ? filteredOpportunities.length : view === "accounts" ? filteredAccounts.length : filteredContacts.length;
  const noun = view === "opportunities" ? "project" : view === "accounts" ? "account" : "contact";
  const countLabel = `${count} ${noun}${count === 1 ? "" : "s"}`;

  const openNew = () => {
    if (view === "opportunities") setModal({ kind: "opportunity" });
    else if (view === "accounts") setModal({ kind: "account" });
    else setModal({ kind: "contact" });
  };

  return (
    <>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <h1 className={text.pageTitle}>{VIEW_LABELS[view]}</h1>
          {view === "opportunities" && (
            <Segmented<CrmLayout>
              ariaLabel="Layout"
              value={layout}
              onChange={changeLayout}
              options={[
                { value: "list", label: "List", icon: List },
                { value: "kanban", label: "Kanban", icon: Kanban },
              ]}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setModal({ kind: "import" })} className={btnSecondary}>
            <Upload size={14} /> Import
          </button>
          <button type="button" onClick={() => setModal({ kind: "stages" })} className={btnSecondary}>
            <Settings2 size={14} /> Manage Stages
          </button>
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus size={14} /> New {NEW_LABELS[view].toLowerCase()}
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Filter ${VIEW_LABELS[view].toLowerCase()}…`}
            className={`${inputClass} pl-8`}
          />
        </div>

        <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner" className={selectClass}>
          <option value="all">All owners</option>
          <option value="mine">My records</option>
          {members
            .filter((m) => m.user_id !== userId)
            .map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {ownerName(m.user_id)}
              </option>
            ))}
        </select>

        {view === "opportunities" && (
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filter by stage"
            className={selectClass}
          >
            <option value="all">All stages</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}

        {view === "opportunities" && (
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" className={selectClass}>
            {SORTS[view].map((s) => (
              <option key={s.value} value={s.value}>
                Sort: {s.label}
              </option>
            ))}
          </select>
        )}

        <p className={`ml-auto ${text.secondary}`}>
          {countLabel}
          {view === "opportunities" && (
            <>
              <span className="mx-1.5 text-gray-300">·</span>
              <span className="text-gray-900 font-medium">{formatMoney(openValue)}</span> open
            </>
          )}
        </p>
      </div>

      {/* Body */}
      {view === "opportunities" && layout === "kanban" && (
        <OpportunityKanban
          opportunities={filteredOpportunities}
          onAdd={(stageId) => setModal({ kind: "opportunity", stageId })}
        />
      )}
      {view === "opportunities" && layout === "list" && <OpportunityTable rows={filteredOpportunities} />}
      {view === "accounts" && <AccountTable rows={filteredAccounts} />}
      {view === "contacts" && <ContactTable rows={filteredContacts} />}

      {/* Modals */}
      {modal?.kind === "opportunity" && (
        <NewOpportunityModal
          defaultStageId={modal.stageId ?? null}
          onClose={() => setModal(null)}
          onCreated={(o) => router.push(`/crm/projects/${o.id}`)}
        />
      )}
      {modal?.kind === "account" && (
        <NewAccountModal onClose={() => setModal(null)} onCreated={(a) => router.push(`/crm/accounts/${a.id}`)} />
      )}
      {modal?.kind === "contact" && (
        <NewContactModal onClose={() => setModal(null)} onCreated={(c) => router.push(`/crm/contacts/${c.id}`)} />
      )}
      {modal?.kind === "stages" && <ManageStagesModal onClose={() => setModal(null)} />}
      {modal?.kind === "import" && (
        <ImportModal initialKind={view === "contacts" ? "contacts" : "accounts"} onClose={() => setModal(null)} />
      )}
    </>
  );
}
