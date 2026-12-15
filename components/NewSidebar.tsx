"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import { 
  X, 
  Search, 
  BookOpen, 
  FolderPlus,
  Folder,
  FolderOpen,
  FolderClosed,
  FileText,
  LogOut,
  ChevronRight,
  Lock,
  Users,
  CheckSquare,
  type LucideIcon
} from "lucide-react";
import { useProjects } from "@/hooks/useProjects";
import { useOrganizationRole } from "@/hooks/useOrganizationRole";
import { createClient } from "@/lib/supabase/client";
import Image from "next/image";
import PriceBookModal from "./PriceBookModal";
import { useSidebar } from "@/contexts/SidebarContext";
import PersonalizationModal from "./PersonalizationModal";
import ProposalTemplateModal from "./proposal-template/ProposalTemplateModal";
import BillingModal from "./BillingModal";
import MembersModal from "./MembersModal";
import ApiKeysModal from "./ApiKeysModal";
import type { Project } from "@/types/database";
import { PROPOSAL_BUILDER_UI_ENABLED } from "@/lib/features/proposalBuilderUi";

function projectMatchesSearch(project: Project, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (project.project_name.toLowerCase().includes(q)) return true;
  for (const f of project.product_families ?? []) {
    if (f.toLowerCase().includes(q)) return true;
  }
  return false;
}

/**
 * One primary navigation row. Active rows get a forest-green accent bar and icon;
 * the collapsed rail shows icon-only buttons with a native tooltip.
 * Rows stay 44px tall on mobile for touch and 36px on desktop.
 */
function NavItem({
  icon: Icon,
  label,
  expanded,
  isMobile,
  active = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  expanded: boolean;
  isMobile: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={expanded ? undefined : label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`group relative flex items-center rounded-md text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600/30 ${
        expanded ? "w-full gap-2.5 px-2.5" : "w-8 justify-center"
      } ${isMobile ? "min-h-11" : "h-9"} ${
        active
          ? "bg-gray-200/80 text-gray-900 font-medium"
          : "text-gray-600 hover:bg-gray-200/60 hover:text-gray-900"
      }`}
    >
      {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-brand-green" />}
      <Icon
        size={17}
        strokeWidth={active ? 2 : 1.75}
        className={`flex-shrink-0 ${active ? "text-brand-green" : "text-gray-500 group-hover:text-gray-700"}`}
      />
      {expanded && <span className="truncate">{label}</span>}
    </button>
  );
}

interface NewSidebarProps {
  userEmail?: string;
  userName?: string;
}

export default function NewSidebar({ userEmail, userName }: NewSidebarProps) {
  const { isOpen, isMobile, closeSidebar, openSidebar } = useSidebar();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [familyFilter, setFamilyFilter] = useState<string>("all");
  const [projectSort, setProjectSort] = useState<"recent" | "name">("recent");
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());
  const [priceBookOpen, setPriceBookOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [personalizationOpen, setPersonalizationOpen] = useState(false);
  const [personalizationSubMenuOpen, setPersonalizationSubMenuOpen] = useState(false);
  const [proposalTemplateOpen, setProposalTemplateOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [billingInitialView, setBillingInitialView] = useState<"overview" | "edit-plan">("overview");
  const [membersOpen, setMembersOpen] = useState(false);
  const [integrationsSubMenuOpen, setIntegrationsSubMenuOpen] = useState(false);
  const [apiKeysOpen, setApiKeysOpen] = useState(false);
  const [profile, setProfile] = useState<{
    company_name: string | null;
    company_address: string | null;
    company_logo_url: string | null;
  } | null>(null);
  const { projects, loading, fetchProjects } = useProjects();
  const { canViewBilling, canViewMembers, canViewPersonalization, canManageMembers, canManageBilling, canManagePersonalization, isOwner, isSuperAdmin } = useOrganizationRole();
  const canManageIntegrations = isOwner() || isSuperAdmin();
  const pathname = usePathname();
  const activeProject = pathname?.match(/^\/projects\/([^/]+)/)?.[1];

  useEffect(() => {
    if (activeProject) setExpandedProjects((prev) => new Set(prev).add(activeProject));
  }, [activeProject, pathname]);
  const router = useRouter();
  const supabase = createClient();
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const accountButtonRef = useRef<HTMLButtonElement | null>(null);

  const familyOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) {
      for (const f of p.product_families ?? []) {
        if (f?.trim()) set.add(f);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const filteredProjects = useMemo(() => {
    let list = projects.filter((p) => {
      if (familyFilter !== "all") {
        const fams = p.product_families ?? [];
        if (!fams.includes(familyFilter)) return false;
      }
      return true;
    });
    if (projectSort === "name") {
      list = [...list].sort((a, b) =>
        a.project_name.localeCompare(b.project_name, undefined, { sensitivity: "base" })
      );
    } else {
      list = [...list].sort(
        (a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    }
    return list;
  }, [projects, familyFilter, projectSort]);

  // Refresh projects when pathname changes without clearing list UI
  useEffect(() => {
    fetchProjects({ silent: true });
  }, [pathname]);

  // Listen for project update events
  useEffect(() => {
    const handleProjectUpdate = () => {
      fetchProjects({ silent: true });
    };
    
    window.addEventListener('projectUpdated', handleProjectUpdate);
    
    return () => {
      window.removeEventListener('projectUpdated', handleProjectUpdate);
    };
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("profiles")
        .select("company_name, company_address, company_logo_url")
        .eq("id", user.id)
        .single();

      if (!error && data) {
        setProfile(data);
      }
    } catch (error) {
      console.error("Failed to load profile", error);
    }
  }, [supabase]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(target) &&
        accountButtonRef.current &&
        !accountButtonRef.current.contains(target)
      ) {
        setAccountMenuOpen(false);
        setIntegrationsSubMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
        setIntegrationsSubMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountMenuOpen]);

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    if (isMobile) closeSidebar();
    await supabase.auth.signOut();
    router.push("/");
  };

  const isHomePage = pathname === "/dashboard" || pathname === "/projects/new";

  // On mobile the drawer is either fully open (overlay) or fully hidden.
  // On desktop keep the existing expanded / icon-rail behavior.
  const showExpanded = isMobile ? isOpen : isOpen;
  const sidebarWidthClass = isMobile
    ? isOpen
      ? "translate-x-0 w-72"
      : "-translate-x-full w-72"
    : isOpen
      ? "w-64"
      : "w-14";

  const navigateAndClose = (href: string) => {
    // Re-selecting a section should also return from Log, Chat or an open proposal.
    if (pathname === href && href.startsWith("/projects/")) {
      window.dispatchEvent(new Event("projectSectionSelected"));
    }
    router.push(href);
    if (isMobile) closeSidebar();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {isMobile && isOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          aria-label="Close navigation menu"
          onClick={closeSidebar}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-[100dvh] bg-[#f9f9f9] border-r border-gray-200 transition-all duration-300 z-50 flex flex-col overflow-hidden safe-area-top ${sidebarWidthClass}`}
        aria-hidden={isMobile && !isOpen}
      >
        {/* Header Section */}
        <div className={`p-3 border-b border-gray-200 ${showExpanded ? "" : "flex flex-col items-center"}`}>
          <div className={`flex items-center ${showExpanded ? "justify-between mb-4" : "justify-center mb-3"}`}>
            {/* Logo / Toggle Button */}
            {showExpanded ? (
              <>
                <div className="flex items-center gap-2">
                  <Image
                    src="/quotetree-icon.svg"
                    alt="QuoteTree Logo"
                    width={40}
                    height={40}
                    className="w-10 h-10 mix-blend-multiply"
                    style={{ background: 'transparent' }}
                    priority
                  />
                  {isMobile && (
                    <span className="text-sm font-semibold text-gray-900">QuoteTree</span>
                  )}
                </div>
                <button
                  onClick={closeSidebar}
                  className="p-2 min-h-11 min-w-11 inline-flex items-center justify-center hover:bg-gray-200 rounded-lg transition-colors"
                  aria-label="Close sidebar"
                >
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="text-gray-700"
                  >
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M3 8C3 7.44772 3.44772 7 4 7H20C20.5523 7 21 7.44772 21 8C21 8.55228 20.5523 9 20 9H4C3.44772 9 3 8.55228 3 8ZM3 16C3 15.4477 3.44772 15 4 15H14C14.5523 15 15 15.4477 15 16C15 16.5523 14.5523 17 14 17H4C3.44772 17 3 16.5523 3 16Z"
                      fill="currentColor"
                    />
                  </svg>
                </button>
              </>
            ) : (
              <button
                onClick={openSidebar}
                className="p-1.5 hover:bg-gray-200 rounded-lg transition-colors"
                aria-label="Open sidebar"
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="text-gray-700"
                >
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M3 8C3 7.44772 3.44772 7 4 7H20C20.5523 7 21 7.44772 21 8C21 8.55228 20.5523 9 20 9H4C3.44772 9 3 8.55228 3 8ZM3 16C3 15.4477 3.44772 15 4 15H14C14.5523 15 15 15.4477 15 16C15 16.5523 14.5523 17 14 17H4C3.44772 17 3 16.5523 3 16Z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            )}
          </div>

          {/* Navigation Items */}
          <nav aria-label="Primary" className={`space-y-0.5 ${showExpanded ? "" : "flex flex-col items-center"}`}>
            <NavItem
              icon={Search}
              label="Search Projects"
              expanded={showExpanded}
              isMobile={isMobile}
              onClick={() => {
                setSearchOpen(true);
                if (isMobile) closeSidebar();
              }}
            />
            <NavItem
              icon={BookOpen}
              label="Price Book"
              expanded={showExpanded}
              isMobile={isMobile}
              onClick={() => {
                setPriceBookOpen(true);
                if (isMobile) closeSidebar();
              }}
            />
            <NavItem
              icon={Users}
              label="CRM"
              expanded={showExpanded}
              isMobile={isMobile}
              active={!!pathname?.startsWith("/crm") && !pathname.startsWith("/crm/tasks")}
              onClick={() => navigateAndClose("/crm")}
            />
            <NavItem
              icon={CheckSquare}
              label="Tasks"
              expanded={showExpanded}
              isMobile={isMobile}
              active={!!pathname?.startsWith("/crm/tasks")}
              onClick={() => navigateAndClose("/crm/tasks")}
            />
            <NavItem
              icon={FolderPlus}
              label="New Project"
              expanded={showExpanded}
              isMobile={isMobile}
              active={isHomePage}
              onClick={() => navigateAndClose("/dashboard")}
            />
          </nav>
        </div>

        {/* Projects List Section - Only show when open */}
        {showExpanded && (
          <div className="flex-1 overflow-y-auto px-2 py-3 min-h-0 flex flex-col overscroll-contain">
            <div className="px-3 mb-2 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Projects
                </h3>
              </div>
              {!loading && projects.length > 0 && (
                <>
                  {familyOptions.length > 0 && (
                    <select
                      value={familyFilter}
                      onChange={(e) => setFamilyFilter(e.target.value)}
                      className="w-full text-xs rounded-md border border-gray-200 bg-white text-gray-800 py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-500"
                      aria-label="Filter by product family"
                    >
                      <option value="all">All product families</option>
                      {familyOptions.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  )}
                  <div
                    className="flex rounded-md border border-gray-200 p-0.5 bg-white"
                    role="group"
                    aria-label="Sort projects"
                  >
                    <button
                      type="button"
                      onClick={() => setProjectSort("recent")}
                      className={`flex-1 text-[10px] font-medium py-1 rounded ${
                        projectSort === "recent"
                          ? "bg-gray-200 text-gray-900"
                          : "text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      Recent
                    </button>
                    <button
                      type="button"
                      onClick={() => setProjectSort("name")}
                      className={`flex-1 text-[10px] font-medium py-1 rounded ${
                        projectSort === "name"
                          ? "bg-gray-200 text-gray-900"
                          : "text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      A–Z
                    </button>
                  </div>
                </>
              )}
            </div>
            {loading ? (
              <div className="px-3 py-2 text-sm text-gray-500">Loading...</div>
            ) : projects.length === 0 ? (
              <div className="px-3 py-2 text-sm text-gray-400">No projects yet</div>
            ) : filteredProjects.length === 0 ? (
              <div className="px-3 py-2 text-sm text-gray-500">
                No projects match your filters.
              </div>
            ) : (
              <div className="space-y-0.5 flex-1 min-h-0">
                {filteredProjects.map(({ id, project_name }) => {
                  const drive = `/projects/${id}`;
                  const expanded = expandedProjects.has(id);
                  const FolderIcon = expanded ? FolderOpen : Folder;
                  const rowHeight = isMobile ? "min-h-11" : "h-9";
                  const sections = [
                    { name: "Drive", href: drive, icon: FolderClosed },
                    ...(PROPOSAL_BUILDER_UI_ENABLED
                      ? [{ name: "Proposal", href: `${drive}/proposal`, icon: FileText }]
                      : []),
                  ];
                  return (
                    <div key={id} className="text-[13px]">
                      <div className={`flex items-stretch rounded-md hover:bg-gray-200/60 ${
                        activeProject === id ? "bg-gray-200/60 text-gray-900 font-medium" : "text-gray-700"
                      }`}>
                        <button
                          type="button"
                          aria-label={`${expanded ? "Collapse" : "Expand"} ${project_name}`}
                          aria-expanded={expanded}
                          onClick={() => setExpandedProjects((prev) => {
                            const next = new Set(prev);
                            if (expanded) next.delete(id);
                            else next.add(id);
                            return next;
                          })}
                          className="grid place-items-center w-6 sm:w-5 shrink-0 rounded hover:bg-gray-300/50"
                        >
                          <ChevronRight size={14} className={`transition-transform ${expanded ? "rotate-90" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedProjects((prev) => new Set(prev).add(id));
                            navigateAndClose(drive);
                          }}
                          className={`flex items-center gap-1.5 min-w-0 flex-1 pr-2 ${rowHeight}`}
                          title={project_name}
                        >
                          <FolderIcon size={15} className={`shrink-0 ${expanded ? "text-brand-green" : "text-gray-500"}`} />
                          <span className="truncate">{project_name}</span>
                        </button>
                      </div>
                      {expanded && (
                        <div className="ml-3 my-1 border-l border-gray-200 space-y-0.5">
                          {sections.map(({ name, href, icon: Icon }) => (
                            <button
                              type="button"
                              key={href}
                              aria-current={pathname === href ? "page" : undefined}
                              onClick={() => navigateAndClose(href)}
                              className={`flex items-center gap-2 px-3 w-full rounded-md transition-colors ${rowHeight} ${
                                pathname === href ? "bg-brand-green/10 text-brand-green font-medium" : "text-gray-600 hover:bg-gray-200/60"
                              }`}
                            >
                              <Icon size={15} />{name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Spacer to push user section to bottom when collapsed */}
        {!showExpanded && <div className="flex-1" />}

        {/* User Profile Section — pinned so Sign Out stays visible on mobile */}
        <div
          className={`border-t border-gray-200 shrink-0 bg-[#f9f9f9] ${
            showExpanded ? "p-3 pb-safe" : "p-2 flex flex-col items-center pb-safe"
          }`}
        >
          {showExpanded ? (
            <>
              <button
                ref={accountButtonRef}
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className="w-full flex items-center gap-3 px-3 py-2.5 min-h-11 rounded-lg hover:bg-gray-200 transition-colors text-left mb-1"
              >
                <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white text-sm font-medium">
                  {userName?.charAt(0).toUpperCase() || userEmail?.charAt(0).toUpperCase() || "U"}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {profile?.company_name || userName || userEmail}
                  </p>
                  <p className="text-xs text-gray-500 truncate">
                    {userEmail}
                  </p>
                </div>
                <ChevronRight
                  size={16}
                  className={`text-gray-400 transition-transform ${accountMenuOpen ? "rotate-90" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2.5 min-h-11 rounded-lg text-red-600 hover:bg-red-50 transition-colors text-sm font-medium"
              >
                <LogOut size={16} />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <button
              ref={accountButtonRef}
              onClick={() => setAccountMenuOpen((prev) => !prev)}
              className="p-2 min-h-11 min-w-11 inline-flex items-center justify-center hover:bg-gray-200 rounded-lg transition-colors"
              title={userName || userEmail || "User"}
            >
              <div className="w-6 h-6 rounded-full bg-green-600 flex items-center justify-center text-white text-xs font-medium">
                {userName?.charAt(0).toUpperCase() || userEmail?.charAt(0).toUpperCase() || "U"}
              </div>
            </button>
          )}
        </div>
      </aside>

      {accountMenuOpen && (
        <div
          ref={accountMenuRef}
          className={`fixed z-[60] bg-white rounded-xl shadow-xl border border-gray-200 w-[min(18rem,calc(100vw-1.5rem))] ${
            isMobile ? "left-3 right-3 bottom-20 mx-auto" : ""
          }`}
          style={
            isMobile
              ? undefined
              : {
                  left: showExpanded ? 24 : 68,
                  bottom: 120,
                }
          }
        >
          <div className="px-4 py-3 border-b border-gray-200">
            <p className="text-sm font-semibold text-gray-900">
              {profile?.company_name || userName || "Workspace"}
            </p>
            <p className="text-xs text-gray-500 truncate">{userEmail}</p>
          </div>
          <div className="py-2">
            <div className="relative">
              <button
                onClick={() => {
                  if (!canManagePersonalization()) return;
                  if (!PROPOSAL_BUILDER_UI_ENABLED) {
                    setAccountMenuOpen(false);
                    setPersonalizationOpen(true);
                    return;
                  }
                  setPersonalizationSubMenuOpen((v) => !v);
                }}
                disabled={!canManagePersonalization()}
                className={`w-full flex items-center justify-between px-4 py-2 text-sm transition-colors ${
                  canManagePersonalization()
                    ? "text-gray-700 hover:bg-gray-100 cursor-pointer"
                    : "text-gray-400 cursor-not-allowed opacity-60"
                }`}
                title={!canManagePersonalization() ? "Owner access only" : ""}
              >
                <span className="flex items-center gap-2">
                  Personalization
                  {!canManagePersonalization() && <Lock size={14} className="text-gray-400" />}
                </span>
                {PROPOSAL_BUILDER_UI_ENABLED && (
                  <ChevronRight size={14} className="text-gray-400" />
                )}
              </button>

              {PROPOSAL_BUILDER_UI_ENABLED && personalizationSubMenuOpen && canManagePersonalization() && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setPersonalizationSubMenuOpen(false)}
                  />
                  <div className="absolute left-0 sm:left-full top-full sm:top-0 mt-1 sm:mt-0 sm:ml-1 z-50 w-44 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
                    <button
                      onClick={() => {
                        setPersonalizationSubMenuOpen(false);
                        setAccountMenuOpen(false);
                        setPersonalizationOpen(true);
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      Quote template
                    </button>
                    <button
                      onClick={() => {
                        setPersonalizationSubMenuOpen(false);
                        setAccountMenuOpen(false);
                        setProposalTemplateOpen(true);
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      Proposal template
                    </button>
                  </div>
                </>
              )}
            </div>
            <button
              onClick={() => {
                if (canManageMembers()) {
                  setAccountMenuOpen(false);
                  setMembersOpen(true);
                }
              }}
              disabled={!canManageMembers()}
              className={`w-full flex items-center justify-between px-4 py-2 text-sm transition-colors ${
                canManageMembers()
                  ? "text-gray-700 hover:bg-gray-100 cursor-pointer"
                  : "text-gray-400 cursor-not-allowed opacity-60"
              }`}
              title={!canManageMembers() ? "Owner access only" : ""}
            >
              <span className="flex items-center gap-2">
                Members
                {!canManageMembers() && <Lock size={14} className="text-gray-400" />}
              </span>
              <ChevronRight size={14} className="text-gray-400" />
            </button>
            <button
              onClick={() => {
                if (canManageBilling()) {
                  setAccountMenuOpen(false);
                  setBillingInitialView("edit-plan");
                  setBillingOpen(true);
                }
              }}
              disabled={!canManageBilling()}
              className={`w-full flex items-center justify-between px-4 py-2.5 min-h-11 text-sm transition-colors ${
                canManageBilling()
                  ? "text-gray-700 hover:bg-gray-100 cursor-pointer"
                  : "text-gray-400 cursor-not-allowed opacity-60"
              }`}
              title={!canManageBilling() ? "Owner access only" : ""}
            >
              <span className="flex items-center gap-2">
                Billing
                {!canManageBilling() && <Lock size={14} className="text-gray-400" />}
              </span>
              <ChevronRight size={14} className="text-gray-400" />
            </button>
            <div className="relative">
              <button
                onClick={() => {
                  if (!canManageIntegrations) return;
                  setIntegrationsSubMenuOpen((v) => !v);
                }}
                disabled={!canManageIntegrations}
                className={`w-full flex items-center justify-between px-4 py-2.5 min-h-11 text-sm transition-colors ${
                  canManageIntegrations
                    ? "text-gray-700 hover:bg-gray-100 cursor-pointer"
                    : "text-gray-400 cursor-not-allowed opacity-60"
                }`}
                title={!canManageIntegrations ? "Owner or super admin access only" : ""}
              >
                <span className="flex items-center gap-2">
                  Integrations
                  {!canManageIntegrations && <Lock size={14} className="text-gray-400" />}
                </span>
                <ChevronRight size={14} className="text-gray-400" />
              </button>

              {integrationsSubMenuOpen && canManageIntegrations && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIntegrationsSubMenuOpen(false)}
                  />
                  <div className="absolute left-0 sm:left-full top-full sm:top-0 mt-1 sm:mt-0 sm:ml-1 z-50 w-44 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
                    <button
                      onClick={() => {
                        setIntegrationsSubMenuOpen(false);
                        setAccountMenuOpen(false);
                        setApiKeysOpen(true);
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      API Keys
                    </button>
                  </div>
                </>
              )}
            </div>
            <div className="my-1 border-t border-gray-100" />
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2 px-4 py-2.5 min-h-11 text-sm text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut size={16} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Search Modal */}
      {searchOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-start justify-center pt-20">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl mx-4">
            <div className="p-4 border-b border-gray-200 flex items-center gap-3">
              <Search size={20} className="text-gray-400" />
              <input
                type="text"
                placeholder="Search name or product family…"
                className="flex-1 bg-transparent border-none outline-none text-lg"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery("");
                }}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-4">
              {(() => {
                const modalMatches = projects.filter((p) =>
                  projectMatchesSearch(p, searchQuery)
                );
                modalMatches.sort(
                  (a, b) =>
                    new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
                );

                return modalMatches.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    {searchQuery.trim()
                      ? "No matching projects found"
                      : "Type to search by name or product family"}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {modalMatches.map((project) => (
                      <button
                        key={project.id}
                        onClick={() => {
                          navigateAndClose(`/projects/${project.id}`);
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="w-full text-left p-3 rounded-lg hover:bg-gray-100 transition-colors"
                      >
                        <h4 className="font-medium">{project.project_name}</h4>
                        <p className="text-sm text-gray-500">
                          Updated {new Date(project.updated_at).toLocaleDateString()}
                          {(project.product_families?.length ?? 0) > 0 && (
                            <span className="block text-xs mt-0.5 text-gray-400 truncate">
                              {(project.product_families ?? []).join(" · ")}
                            </span>
                          )}
                        </p>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Price Book Modal */}
      <PriceBookModal
        isOpen={priceBookOpen}
        onClose={() => setPriceBookOpen(false)}
      />

      <PersonalizationModal
        isOpen={personalizationOpen}
        onClose={() => setPersonalizationOpen(false)}
        onUpdated={(updated) => {
          setProfile(updated);
        }}
      />

      {PROPOSAL_BUILDER_UI_ENABLED && (
        <ProposalTemplateModal
          isOpen={proposalTemplateOpen}
          onClose={() => setProposalTemplateOpen(false)}
        />
      )}

      <BillingModal
        isOpen={billingOpen}
        initialView={billingInitialView}
        onClose={() => {
          setBillingOpen(false);
          setBillingInitialView("overview");
        }}
      />

      <MembersModal
        isOpen={membersOpen}
        onClose={() => setMembersOpen(false)}
        onOpenBilling={(opts) => {
          setMembersOpen(false);
          setBillingInitialView(opts?.upgrade ? "edit-plan" : "overview");
          setBillingOpen(true);
        }}
      />

      <ApiKeysModal
        isOpen={apiKeysOpen}
        onClose={() => setApiKeysOpen(false)}
      />
    </>
  );
}

