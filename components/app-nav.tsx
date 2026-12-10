"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, ChartNoAxesCombined, Clock3, FolderKanban, LayoutDashboard, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";

const icons = {
  dashboard: LayoutDashboard,
  projects: FolderKanban,
  tasks: ListChecks,
  timesheets: Clock3,
  crm: BriefcaseBusiness,
  analytics: ChartNoAxesCombined,
};

export type NavItem = { href: string; label: string; icon: keyof typeof icons };

export function AppNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary navigation" className="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 text-sm [scrollbar-width:none]">
      {items.map((item) => {
        const Icon = icons[item.icon];
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 transition-colors duration-200 sm:px-3",
              active ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/[0.07] hover:text-white",
            )}
            href={item.href}
            key={item.href}
          >
            <Icon aria-hidden="true" className="hidden size-4 sm:block" />
            {item.label}
            {active && <span aria-hidden="true" className="absolute inset-x-3 -bottom-[13px] h-0.5 animate-fade-in rounded-full bg-brand" />}
          </Link>
        );
      })}
    </nav>
  );
}
