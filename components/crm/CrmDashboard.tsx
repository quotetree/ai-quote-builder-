"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, CheckSquare, ChevronDown, Kanban, List, Plus, Search, Settings2, Upload, X } from "lucide-react";
import { useCrm } from "@/components/crm/CrmProvider";
import { AccountTable, ContactTable, OpportunityTable } from "@/components/crm/CrmLists";
import ForecastView, { type ForecastDrill } from "@/components/crm/ForecastView";
import TasksView, { useOverdueTaskCount } from "@/components/crm/tasks";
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
  surface,
  text,
} from "@/components/crm/ui";
import { contactDisplayName, formatMoney } from "@/lib/crm/constants";
import {
  FORECAST_FILTER_OPTIONS,
  inRange,
  isPastDue,
  isUndated,
  matchesForecastFilter,
  type DateRange,
  type ForecastFilter,
} from "@/lib/crm/forecast";
import type { CrmLayout, CrmView } from "@/types/crm";

const VIEW_LABELS: Record<CrmView, string> = {
  opportunities: "Projects",
  accounts: "Accounts",
  contacts: "Contacts",
  forecast: "Forecast",
  tasks: "Tasks",
};

const NEW_LABELS: Record<CrmView, string> = {
  opportunities: "Project",
  accounts: "Account",
  contacts: "Contact",
  forecast: "Project",
  tasks: "Task",
};

const SORTS: Record<CrmView, { value: string; label: string }[]> = {
  opportunities: [
    { value: "newest", label: "Newest first" },
    { value: "amount", label: "Amount (high to low)" },
    { value: "close", label: "Forecast date (soonest)" },
    { value: "name", label: "Name (A–Z)" },
  ],
  forecast: [{ value: "newest", label: "Newest first" }],
  tasks: [{ value: "newest", label: "Newest first" }],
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

export default function CrmDashboard() {
  const router = useRouter();
  const { accounts, contacts, opportunities, stages, accountById, contactById, ownerName, members, userId } = useCrm();

  const [view, setView] = useState<CrmView>("opportunities");
  const [layout, setLayout] = useState<CrmLayout>("kanban");
  const [search, setSearch] = useState("");
  const [owner, setOwner] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  // Set by the Forecast charts (or the filter dropdown) to narrow the Projects list.
  const [forecastFilter, setForecastFilter] = useState<ForecastFilter>("all");
  const [dateRange, setDateRange] = useState<DateRange | null>(null);
  const [attention, setAttention] = useState<"past_due" | "undated" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const overdueTasks = useOverdueTaskCount();
  const [modal, setModal] = useState<ModalState>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Remember the last view/layout between visits.
  useEffect(() => {
    const savedView = localStorage.getItem("crm:view") as CrmView | null;
    const savedLayout = localStorage.getItem("crm:layout") as CrmLayout | null;
    if (savedView && savedView in VIEW_LABELS) setView(savedView);
    if (savedLayout === "list" || savedLayout === "kanban") setLayout(savedLayout);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const changeView = (next: CrmView) => {
    setView(next);
    setMenuOpen(false);
    setSearch("");
    setStageFilter("all");
    setSort(SORTS[next][0].value);
    // Filters that came from a chart click only apply until you leave the Projects list.
    clearForecastDrill();
    localStorage.setItem("crm:view", next);
  };

  const clearForecastDrill = () => {
    setForecastFilter("all");
    setDateRange(null);
    setAttention(null);
  };

  /** A chart / KPI click on the Forecast page: jump to the Projects list with that slice applied. */
  const drillIntoProjects = (drill: ForecastDrill) => {
    setView("opportunities");
    setSearch("");
    setStageFilter("all");
    setOwner("all");
    setSort(drill.attention ? "close" : "amount");
    setForecastFilter(drill.filter);
    setDateRange(drill.range ?? null);
    setAttention(drill.attention ?? null);
    localStorage.setItem("crm:view", "opportunities");
  };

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
      if (!matchesForecastFilter(o.forecast_category, forecastFilter)) return false;
      if (dateRange && !inRange(o.close_date, dateRange)) return false;
      if (attention === "past_due" && !isPastDue(o)) return false;
      if (attention === "undated" && !isUndated(o)) return false;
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
  }, [opportunities, owner, stageFilter, forecastFilter, dateRange, attention, q, sort, userId, accountById, contactById]);

  const filteredAccounts = useMemo(() => {
    const rows = accounts.filter(
      (a) =>
        ownerOk(a.owner_id) &&
        (!q || `${a.name} ${a.industry ?? ""} ${a.phone ?? ""} ${a.website ?? ""}`.toLowerCase().includes(q))
    );
    return sort === "newest" ? rows.sort((a, b) => b.created_at.localeCompare(a.created_at)) : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, owner, q, sort, userId]);

  const filteredContacts = useMemo(() => {
    const rows = contacts.filter(
      (c) =>
        ownerOk(c.owner_id) &&
        (!q ||
          `${contactDisplayName(c)} ${c.title ?? ""} ${c.email ?? ""} ${c.phone ?? ""} ${accountById(c.account_id)?.name ?? ""}`
            .toLowerCase()
            .includes(q))
    );
    return sort === "newest" ? rows.sort((a, b) => b.created_at.localeCompare(a.created_at)) : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts, owner, q, sort, userId, accountById]);

  // "Open" dollars = projects still being forecast (not won, stale or expired).
  const openValue = useMemo(
    () =>
      filteredOpportunities
        .filter((o) => o.forecast_category === "forecasted" || o.forecast_category === "non_forecasted")
        .reduce((sum, o) => sum + o.amount, 0),
    [filteredOpportunities]
  );

  const count =
    view === "opportunities" ? filteredOpportunities.length : view === "accounts" ? filteredAccounts.length : filteredContacts.length;
  const noun = view === "opportunities" ? "project" : view === "accounts" ? "account" : "contact";
  const countLabel = `${count} ${noun}${count === 1 ? "" : "s"}`;
  const isListView = view === "opportunities" || view === "accounts" || view === "contacts";
  const drillLabel = [
    attention === "past_due" ? "Past forecast date" : attention === "undated" ? "No forecast date" : null,
    forecastFilter !== "all" ? FORECAST_FILTER_OPTIONS.find((f) => f.value === forecastFilter)?.label.split(" (")[0] : null,
    dateRange ? dateRange.label : null,
  ].filter(Boolean);

  const openNew = () => {
    if (view === "opportunities" || view === "forecast") setModal({ kind: "opportunity" });
    else if (view === "accounts") setModal({ kind: "account" });
    else setModal({ kind: "contact" });
  };

  return (
    <>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className={`flex items-center gap-1 -ml-1.5 px-1.5 h-8 rounded-md hover:bg-gray-100 ${text.pageTitle}`}
            >
              {VIEW_LABELS[view]}
              <ChevronDown size={15} className="text-gray-400" />
            </button>
            {menuOpen && (
              <div role="menu" className={`absolute left-0 top-full mt-1 z-30 w-44 py-1 ${surface.popover}`}>
                {(Object.keys(VIEW_LABELS) as CrmView[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="menuitem"
                    onClick={() => changeView(v)}
                    className={`w-full text-left px-3 py-1.5 text-[13px] hover:bg-gray-50 ${
                      v === view ? "font-medium text-green-800" : "text-gray-700"
                    }`}
                  >
                    {VIEW_LABELS[v]}
                    {v === "tasks" && overdueTasks > 0 && (
                      <span className="ml-1.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-medium">
                        {overdueTasks}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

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
          {/* Always-visible shortcuts: the forecast and the task bar */}
          <button
            type="button"
            onClick={() => changeView("forecast")}
            aria-pressed={view === "forecast"}
            className={`${btnSecondary} ${view === "forecast" ? "!bg-gray-100 !border-gray-400" : ""}`}
          >
            <BarChart3 size={14} /> Forecast
          </button>
          <button
            type="button"
            onClick={() => changeView("tasks")}
            aria-pressed={view === "tasks"}
            className={`${btnSecondary} ${view === "tasks" ? "!bg-gray-100 !border-gray-400" : ""}`}
          >
            <CheckSquare size={14} /> Tasks
            {overdueTasks > 0 && (
              <span
                title={`${overdueTasks} overdue`}
                className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-medium"
              >
                {overdueTasks}
              </span>
            )}
          </button>
          {isListView && (
            <>
              <span className="w-px h-5 bg-gray-200 mx-1" aria-hidden />
              <button type="button" onClick={() => setModal({ kind: "import" })} className={btnSecondary}>
                <Upload size={14} /> Import
              </button>
              <button type="button" onClick={() => setModal({ kind: "stages" })} className={btnSecondary}>
                <Settings2 size={14} /> Manage fields
              </button>
            </>
          )}
          {view !== "tasks" && (
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus size={14} /> New {NEW_LABELS[view].toLowerCase()}
            </button>
          )}
        </div>
      </div>

      {/* Toolbar */}
      {isListView && (
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${VIEW_LABELS[view].toLowerCase()}…`}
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
          <select
            value={forecastFilter}
            onChange={(e) => {
              setForecastFilter(e.target.value as ForecastFilter);
              setAttention(null);
            }}
            aria-label="Filter by forecast"
            className={selectClass}
          >
            {FORECAST_FILTER_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.value === "all" || f.value === "pipeline" ? f.label.split(" (")[0] : f.label}
              </option>
            ))}
          </select>
        )}

        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" className={selectClass}>
          {SORTS[view].map((s) => (
            <option key={s.value} value={s.value}>
              Sort: {s.label}
            </option>
          ))}
        </select>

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
      )}

      {/* Active drill-down from the Forecast page */}
      {view === "opportunities" && drillLabel.length > 0 && (
        <div className="flex items-center gap-2 mb-3">
          <span className={text.label}>Showing:</span>
          <span className="inline-flex items-center gap-1.5 h-6 pl-2.5 pr-1 text-xs font-medium rounded-full bg-gray-900 text-white">
            {drillLabel.join(" · ")}
            <button
              type="button"
              onClick={clearForecastDrill}
              aria-label="Clear filter"
              className="inline-flex items-center justify-center w-4 h-4 rounded-full hover:bg-white/20"
            >
              <X size={11} />
            </button>
          </span>
          <button type="button" onClick={() => changeView("forecast")} className="text-xs text-green-700 hover:underline">
            Back to forecast
          </button>
        </div>
      )}

      {/* Body */}
      {view === "forecast" && <ForecastView onDrill={drillIntoProjects} />}
      {view === "tasks" && <TasksView />}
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
