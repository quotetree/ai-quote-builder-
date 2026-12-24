"use client";

import Link from "next/link";
import { FileText, FolderOpen, MessageSquare } from "lucide-react";
import { PROPOSAL_BUILDER_UI_ENABLED } from "@/lib/features/proposalBuilderUi";

export const PROJECT_CHAT_TAB_ENABLED = process.env.NEXT_PUBLIC_PROJECT_CHAT_TAB_ENABLED === "true";

interface ProjectTabsProps {
  projectId: string;
  active: "drive" | "log" | "proposal" | "chat";
  onDrive?: () => void;
  onQuotes?: () => void;
  onChat?: () => void;
}

export default function ProjectTabs({ projectId, active, onDrive, onQuotes, onChat }: ProjectTabsProps) {
  const drive = `/projects/${projectId}`;
  const tabs = [
    { id: "drive", label: "Drive", icon: FolderOpen, href: drive, select: onDrive },
    { id: "log", label: "Quotes", icon: FileText, href: `${drive}?tab=log`, select: onQuotes },
    { id: "proposal", label: "Proposals", icon: FileText, href: `${drive}/proposal`,
      hidden: !PROPOSAL_BUILDER_UI_ENABLED,
      select: active === "proposal" ? () => window.dispatchEvent(new Event("projectSectionSelected")) : undefined },
    { id: "chat", label: "Chat", icon: MessageSquare, href: `${drive}?tab=chat`, select: onChat,
      hidden: !PROJECT_CHAT_TAB_ENABLED },
  ];

  return (
    <nav aria-label="Project" className="flex shrink-0 border-b border-gray-200 bg-white px-2 sm:px-4 overflow-x-auto">
      {tabs.map(({ id, label, icon: Icon, href, select, hidden }) => {
        if (hidden) return null;
        const className = `px-3 sm:px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 min-h-11 shrink-0 ${
          active === id ? "border-gray-900 text-gray-900" : "border-transparent text-gray-600 hover:text-gray-900"
        }`;
        const content = <><Icon size={16} className="opacity-70" />{label}</>;
        return select ? (
          <button key={id} type="button" aria-pressed={active === id} onClick={select} className={className}>{content}</button>
        ) : (
          <Link key={id} href={href} className={className}>{content}</Link>
        );
      })}
    </nav>
  );
}
