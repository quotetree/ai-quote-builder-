"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Building2, CheckSquare, Folder, Search, UserRound, X } from "lucide-react";
import { useSidebar } from "@/contexts/SidebarContext";
import { contactDisplayName, formatDate } from "@/lib/crm/constants";
import { useCrm } from "./CrmProvider";
import { TaskEditModal } from "./tasks";

const tabs = [
  { label: "Projects", href: "/crm", prefix: "/crm/projects" },
  { label: "Accounts", href: "/crm/accounts" },
  { label: "Contacts", href: "/crm/contacts" },
  { label: "Tasks", href: "/crm/tasks" },
];
const icons = { Project: Folder, Account: Building2, Contact: UserRound, Task: CheckSquare };
type Hit = {
  kind: keyof typeof icons;
  id: string;
  name: string;
  detail: string;
  keywords: string;
  href?: string;
};

export default function CrmNavigation() {
  const path = usePathname();
  const router = useRouter();
  const { isOpen, isMobile } = useSidebar();
  const { accounts, contacts, opportunities, tasks, stageById } = useCrm();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const task = tasks.find((item) => item.id === taskId);
  const term = query.trim().toLowerCase();
  const expanded = open && !!term;

  const records = useMemo(() => {
    const rows: Hit[] = [];
    const companies = new Map(accounts.map((a) => [a.id, a.name]));
    const projects = new Map(opportunities.map((p) => [p.id, p.name]));
    for (const a of accounts) {
      rows.push({ kind: "Account", id: a.id, name: a.name, detail: a.website || a.industry || a.phone || "",
        keywords: [a.phone, a.industry, a.billing_address].join(" "), href: `/crm/accounts/${a.id}` });
    }
    for (const c of contacts) {
      rows.push({ kind: "Contact", id: c.id, name: contactDisplayName(c),
        detail: [companies.get(c.account_id ?? ""), c.email || c.title].filter(Boolean).join(" · "),
        keywords: [c.title, c.phone, c.mobile].join(" "), href: `/crm/contacts/${c.id}` });
    }
    for (const p of opportunities) {
      rows.push({ kind: "Project", id: p.id, name: p.name,
        detail: [companies.get(p.account_id ?? ""), stageById(p.stage_id)?.name].filter(Boolean).join(" · "),
        keywords: "", href: `/crm/projects/${p.id}` });
    }
    for (const t of tasks) {
      rows.push({ kind: "Task", id: t.id, name: t.title,
        detail: [projects.get(t.opportunity_id ?? "") || companies.get(t.account_id ?? ""),
          t.status === "done" ? "Completed" : t.due_date ? formatDate(t.due_date) : "Open"].filter(Boolean).join(" · "),
        keywords: "" });
    }
    return rows.map((row) => ({ ...row, search: [row.name, row.detail, row.keywords].join(" ").toLowerCase() }));
  }, [accounts, contacts, opportunities, tasks, stageById]);

  const results = useMemo(() => {
    if (!term) return [];
    const words = term.split(/\s+/);
    const rank = (name: string) => {
      const label = name.toLowerCase();
      return label === term ? 0 : label.startsWith(term) ? 1 : label.includes(term) ? 2 : 3;
    };
    return records.filter((r) => words.every((word) => r.search.includes(word)))
      .sort((a, b) => rank(a.name) - rank(b.name)).slice(0, 40);
  }, [term, records]);

  const active = Math.min(index, results.length - 1);
  function reset() {
    setOpen(false);
    setQuery("");
    setIndex(0);
  }
  useEffect(() => { reset(); setTaskId(null); }, [path]);
  useEffect(() => {
    if (expanded) document.getElementById(`crm-hit-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, expanded]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !document.querySelector('[role="dialog"]')) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  function choose(hit: Hit) {
    reset();
    input.current?.blur();
    if (hit.href) router.push(hit.href);
    else setTaskId(hit.id);
  }

  return (
    <>
      <div className={`sticky top-14 md:top-0 z-20 -mt-5 mb-5 -mx-4 sm:-mx-6 px-4 sm:px-6 border-b border-gray-200 bg-white flex gap-x-6 flex-wrap items-center ${isOpen && !isMobile ? "lg:flex-nowrap" : "md:flex-nowrap"}`}>
        <div className="relative w-full max-w-full py-2.5 flex-auto" onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-2.5 text-gray-500 pointer-events-none" />
            <input ref={input} role="combobox" aria-label="Search CRM" aria-expanded={expanded}
              aria-controls={expanded ? "crm-hits" : undefined} aria-autocomplete="list"
              aria-activedescendant={expanded && active >= 0 ? `crm-hit-${active}` : undefined}
              autoComplete="off" placeholder="Search CRM…" value={query}
              className="w-full h-9 rounded-lg border border-gray-200 bg-gray-50 pl-9 pr-12 text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none focus:bg-white focus:border-[#2b5948] focus:ring-2 focus:ring-emerald-900/10"
              onFocus={() => setOpen(true)}
              onChange={(e) => { setQuery(e.target.value); setIndex(0); setOpen(true); }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") { reset(); input.current?.blur(); }
                if (!expanded || !results.length) return;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setIndex((active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
                }
                if (e.key === "Enter") { e.preventDefault(); choose(results[active]); }
              }} />
            {query && (
              <button type="button" aria-label="Clear search" className="absolute top-0 right-0 h-9 px-3 text-gray-500 hover:text-gray-900"
                onClick={() => { reset(); input.current?.focus(); }}><X size={16} /></button>
            )}
          </div>
          {expanded && (
            <div id="crm-hits" role="listbox" aria-label="CRM results"
              className="absolute left-0 top-[calc(100%-4px)] w-[max(100%,440px)] max-w-[calc(100vw-2rem)] max-h-[55dvh] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl z-30">
              {!results.length && <p className="p-4 text-sm text-gray-500">No matching records. Try a name, company or email.</p>}
              {results.map((hit, i) => {
                const Icon = icons[hit.kind];
                return (
                  <div key={hit.kind + hit.id} id={`crm-hit-${i}`} role="option" aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => choose(hit)}
                    className={`flex cursor-pointer gap-3 items-center rounded-lg px-2.5 py-2.5 hover:bg-gray-50 ${i === active ? "bg-emerald-50" : ""}`}>
                    <span className="flex w-20 shrink-0 gap-1.5 items-center text-[11px] font-semibold text-[#2b5948]">
                      <Icon size={14} />{hit.kind}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-gray-900">{hit.name}</span>
                      {hit.detail && <span className="block truncate text-xs text-gray-500 mt-0.5">{hit.detail}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <nav aria-label="CRM" className="flex shrink-0 w-full justify-between md:w-auto md:gap-5 lg:gap-7">
          {tabs.map(({ label, href, prefix }) => {
            const selected = path === href || path.startsWith((prefix ?? href) + "/");
            return <Link key={href} href={href} aria-current={selected ? "page" : undefined}
              className={`flex items-center h-10 md:h-14 border-b-2 -mb-px text-[13px] font-medium transition-colors ${selected ? "border-[#2b5948] text-[#244b3d]" : "border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300"}`}>
              {label}
            </Link>;
          })}
        </nav>
      </div>
      {task && <TaskEditModal task={task} onClose={() => setTaskId(null)} />}
    </>
  );
}
