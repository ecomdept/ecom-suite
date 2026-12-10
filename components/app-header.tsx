import Link from "next/link";
import { AppNav, type NavItem } from "@/components/app-nav";
import { LogoutButton } from "@/components/logout-button";
import { GlobalSearch } from "@/components/global-search";
import { NotificationsSidebar } from "@/components/notifications-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { getViewer } from "@/lib/auth/viewer";
import type { NotificationItem } from "@/app/notifications/actions";

export async function AppHeader() {
  const viewer = await getViewer();
  const notificationResult = await viewer.supabase
    .from("notifications")
    .select("id, notification_type, project_id, ticket_id, message, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(30);
  if (notificationResult.error) console.error("notification list failed", { code: notificationResult.error.code, message: notificationResult.error.message });
  const notifications = (notificationResult.data ?? []).filter(
    (notification) => notification.notification_type === "ticket_assignment" || notification.notification_type === "comment_mention",
  ) as NotificationItem[];

  const items: NavItem[] = [{ href: "/dashboard", label: "Dashboard", icon: "dashboard" }];
  if (viewer.isAgency) {
    items.push(
      { href: "/projects", label: "Projects", icon: "projects" },
      { href: "/my-tasks", label: "My tasks", icon: "tasks" },
      { href: "/timesheets", label: "Timesheets", icon: "timesheets" },
    );
  }
  if (viewer.isManager) items.push({ href: "/crm", label: "CRM", icon: "crm" });
  if (viewer.isAdmin) items.push({ href: "/analytics", label: "Analytics", icon: "analytics" });

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-ink/95 text-white shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur supports-[backdrop-filter]:bg-ink/90">
      <div className="mx-auto flex min-h-[4.5rem] max-w-[1500px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-3 sm:px-8 lg:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-6 lg:flex-none">
          <Link className="flex shrink-0 items-center gap-3 rounded-md" href="/dashboard">
            <span className="grid size-9 place-items-center bg-brand text-[10px] font-black tracking-tight text-white">ED</span>
            <span className="hidden leading-none sm:block"><span className="block text-[11px] font-bold uppercase tracking-[0.16em]">Ecom</span><span className="mt-1 block text-[9px] uppercase tracking-[0.22em] text-white/60">Workroom</span></span>
            <span className="sr-only">Ecom Department Workroom home</span>
          </Link>
          <AppNav items={items} />
        </div>
        {viewer.isAgency && <GlobalSearch />}
        <div className="flex shrink-0 items-center gap-2"><ThemeToggle /><NotificationsSidebar initialNotifications={notifications} userId={viewer.id} /><LogoutButton /></div>
      </div>
    </header>
  );
}
