import Link from "next/link";
import { ArrowLeft, CalendarDays, Github, Users } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { ArchivedTicketList } from "@/components/projects/archived-ticket-list";
import { KanbanBoard } from "@/components/projects/kanban-board";
import { TicketComposer } from "@/components/projects/ticket-composer";
import { DeleteProjectButton } from "@/components/projects/delete-project-button";
import { ProjectAnalytics } from "@/components/projects/project-analytics";
import { ProjectAdminSettings } from "@/components/projects/project-admin-settings";
import type { ProjectMemberOption } from "@/components/projects/create-project-form";
import { Button } from "@/components/ui/button";
import { markdownToPlainText } from "@/components/ui/markdown-content";
import { getViewer } from "@/lib/auth/viewer";
import { NextActionList, rankNextActions } from "@/components/projects/next-action-list";
import { getNextAction } from "@/lib/projects/ticket-meta";
import { isTicketPriority, isTicketStatus, isTicketType, type TicketPriority, type TicketStatus, type TicketType } from "@/lib/projects/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAppRole, ROLE_LABELS } from "@/lib/auth/roles";
import { formatSprintLabel, getSprintWindow } from "@/lib/projects/sprints";
import { getMonthWindow } from "@/lib/projects/months";

export const instant = false;

const statusLabels = { active: "Active", on_hold: "On hold", completed: "Completed" } as const;
const riskLabels = { on_track: "On track", at_risk: "At risk", off_track: "Off track" } as const;
const statusClasses = { active: "bg-blue-400/15 text-blue-200", on_hold: "bg-white/10 text-white/60", completed: "bg-emerald-400/15 text-emerald-200" } as const;
const riskClasses = { on_track: "bg-emerald-400/15 text-emerald-200", at_risk: "bg-amber-400/15 text-amber-200", off_track: "bg-red-400/15 text-red-200" } as const;

export default async function ProjectBoardPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const viewer = await getViewer();
  if (viewer.isClient) redirect("/dashboard");
  const { supabase, id: userId } = viewer;
  const [{ data: project }, { data: tickets }, { data: memberships }] = await Promise.all([
    supabase.from("projects").select("id, name, description, project_type, client_logo_url, repository_url, retainer_hours, hourly_rate, sprint_start_date, status, risk, rollover_enabled, rollover_cap_hours").eq("id", projectId).maybeSingle(),
    supabase.from("tickets").select("id, title, description, status, priority, ticket_type, estimated_hours, logged_hours, billable_amount, due_date, assignee_id, created_at, updated_at, approval_status, labels, last_activity_at").eq("project_id", projectId).order("created_at", { ascending: false }),
    supabase.from("project_members").select("user_id").eq("project_id", projectId),
  ]);

  if (!project) notFound();
  const typedProject = project as typeof project & {
    project_type: "retainer" | "new_build";
    status: "active" | "on_hold" | "completed";
    risk: "on_track" | "at_risk" | "off_track";
  };
  const projectStatus = typedProject.status as "active" | "on_hold" | "completed";
  const projectRisk = typedProject.risk as "on_track" | "at_risk" | "off_track";
  const sprint = getSprintWindow(typedProject.sprint_start_date);
  const currentMonth = getMonthWindow();
  const previousMonth = getMonthWindow(new Date(), -1);
  const reportingStart = typedProject.sprint_start_date < previousMonth.start
    ? typedProject.sprint_start_date
    : previousMonth.start;
  const [{ data: sprintEntries }, { data: committedHoursResult }] = await Promise.all([
    supabase.rpc("get_project_daily_time_totals", {
      period_start: reportingStart,
      period_end: currentMonth.endExclusive,
    }).eq("project_id", projectId),
    supabase.rpc("get_project_committed_hours", { target_project_id: projectId }),
  ]);
  const dailyTimeEntries = (sprintEntries ?? []) as Array<{ project_id: string; hours: number; work_date: string }>;
  const memberIds = (memberships ?? []).map((membership) => membership.user_id);
  const profileIds = [...new Set([...memberIds, ...(tickets ?? []).map((ticket) => ticket.assignee_id).filter((id): id is string => Boolean(id))])];
  const { data: memberProfiles } = profileIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", profileIds)
    : { data: [] };
  const profileNames = new Map((memberProfiles ?? []).map((profile) => [profile.id, profile.full_name as string | null]));
  const ticketMembers = memberIds.map((memberId) => ({
    id: memberId,
    name: memberProfiles?.find((profile) => profile.id === memberId)?.full_name || `Member ${memberId.slice(0, 8)}`,
  }));
  const canManage = viewer.isManager;
  const isMember = Boolean(memberships?.some((membership) => membership.user_id === userId));
  const moveRules = canManage ? "all" as const : viewer.isContributor && isMember ? "contributor" as const : "none" as const;
  const canCreateTicket = canManage || isMember;
  const validTickets = (tickets ?? []).filter(
    (ticket) => isTicketStatus(ticket.status) && isTicketPriority(ticket.priority) && isTicketType(ticket.ticket_type),
  ) as Array<{
    id: string;
    title: string;
    description: string | null;
    status: TicketStatus;
    priority: TicketPriority;
    ticket_type: TicketType;
    estimated_hours: number;
    logged_hours: number;
    billable_amount: number;
    due_date: string | null;
    assignee_id: string | null;
    created_at: string;
    updated_at: string;
    approval_status: string | null;
    labels: string[];
    last_activity_at: string | null;
  }>;
  const archivedTicketIds = validTickets
    .filter((ticket) => ticket.status === "archived")
    .map((ticket) => ticket.id);
  const { data: archivedSubtasks } = archivedTicketIds.length
    ? await supabase
        .from("ticket_subtasks")
        .select("ticket_id, logged_hours")
        .in("ticket_id", archivedTicketIds)
    : { data: [] };
  const archivedSubtaskHours = new Map<string, number>();
  (archivedSubtasks ?? []).forEach((subtask) => {
    archivedSubtaskHours.set(
      subtask.ticket_id,
      (archivedSubtaskHours.get(subtask.ticket_id) ?? 0) +
        Number(subtask.logged_hours ?? 0),
    );
  });
  const loggedHours = Math.max(0, dailyTimeEntries.reduce((total, entry) => total + Number(entry.hours), 0));
  const estimatedHours = validTickets.reduce((total, ticket) => total + Number(ticket.estimated_hours || 0), 0);
  const sprintLoggedHours = Math.max(0, dailyTimeEntries.reduce((total, entry) => {
    const entryDate = entry.work_date;
    return entryDate >= sprint.start && entryDate < sprint.endExclusive ? total + Number(entry.hours) : total;
  }, 0));
  const monthlyLoggedHours = Math.max(0, dailyTimeEntries.reduce((total, entry) => {
    const entryDate = entry.work_date;
    return entryDate >= currentMonth.start && entryDate < currentMonth.endExclusive ? total + Number(entry.hours) : total;
  }, 0));
  const committedHours = Math.max(0, Number(committedHoursResult ?? 0));
  const previousMonthHours = Math.max(0, dailyTimeEntries.reduce((total, entry) => {
    const entryDate = entry.work_date;
    return entryDate >= previousMonth.start && entryDate < previousMonth.endExclusive ? total + Number(entry.hours) : total;
  }, 0));
  const baseRetainerHours = project.retainer_hours === null ? null : Number(project.retainer_hours);
  const previousUnusedHours = baseRetainerHours === null ? 0 : Math.max(0, baseRetainerHours - previousMonthHours);
  const rolloverHours = typedProject.project_type === "retainer" && typedProject.rollover_enabled
    ? Math.min(previousUnusedHours, typedProject.rollover_cap_hours === null ? previousUnusedHours : Number(typedProject.rollover_cap_hours))
    : 0;
  const activeTickets = validTickets.filter((ticket) => ticket.status !== "completed" && ticket.status !== "archived").length;
  const completedTickets = validTickets.filter((ticket) => ticket.status === "completed").length;
  const boardTickets = validTickets
    .filter((ticket) => ticket.status !== "archived")
    .map((ticket) => ({
      id: ticket.id,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      ticket_type: ticket.ticket_type,
      estimated_hours: ticket.estimated_hours,
      logged_hours: ticket.logged_hours,
      created_at: ticket.created_at,
      due_date: ticket.due_date,
      assignee_id: ticket.assignee_id,
      assignee_name: ticket.assignee_id ? profileNames.get(ticket.assignee_id) || "Team member" : null,
      approval_status: ticket.approval_status,
      labels: ticket.labels,
      last_activity_at: ticket.last_activity_at,
    }));
  const archivedTickets = validTickets
    .filter((ticket) => ticket.status === "archived")
    .map((ticket) => ({
      id: ticket.id,
      title: ticket.title,
      archivedAt: ticket.updated_at,
      estimatedHours: Number(ticket.estimated_hours ?? 0),
      loggedHours:
        Number(ticket.logged_hours ?? 0) +
        (archivedSubtaskHours.get(ticket.id) ?? 0),
    }));
  const upNext = rankNextActions(boardTickets.map((ticket) => ({
    id: ticket.id,
    href: `/projects/${project.id}/tickets/${ticket.id}`,
    title: ticket.title,
    context: ticket.assignee_name ?? "Unassigned",
    action: getNextAction(ticket, false),
  })).filter((item) => item.action.tone === "action" || item.action.stale)).slice(0, 6);
  const analyticsAudience = canManage ? "manager" as const : "contributor" as const;
  const sprintLabel = formatSprintLabel(typedProject.sprint_start_date);

  let userOptions: ProjectMemberOption[] = [];
  let userDirectoryAvailable = false;
  if (canManage) {
    try {
      const adminClient = createAdminClient();
      const [{ data: authData }, { data: profiles }, { data: roles }] = await Promise.all([
        adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 }),
        adminClient.from("profiles").select("id, full_name"),
        adminClient.from("user_roles").select("user_id, role"),
      ]);
      const names = new Map(profiles?.map((profile) => [profile.id, profile.full_name]));
      const roleById = new Map(roles?.map((role) => [role.user_id, role.role]));
      userDirectoryAvailable = true;
      userOptions = (authData?.users ?? []).map((user) => {
        const role = roleById.get(user.id);
        return {
          id: user.id,
          name: names.get(user.id) || (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "") || user.email?.split("@")[0] || "Unknown user",
          email: user.email ?? "No email",
          role: role && isAppRole(role) ? ROLE_LABELS[role] : "No role",
        };
      });
    } catch {
      userOptions = [];
    }
  }

  return (
    <main className="min-h-svh bg-canvas text-slate-950">
      <AppHeader />
      <div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8">
        <Button asChild className="-ml-3 text-slate-500" variant="ghost"><Link href="/projects"><ArrowLeft aria-hidden="true" />All projects</Link></Button>
        <div className="relative mt-4 overflow-hidden rounded-[2rem] bg-ink px-6 py-8 text-white shadow-[0_24px_70px_rgba(23,23,23,.16)] sm:px-9 sm:py-11">
          <div className="absolute -right-20 -top-32 size-80 rounded-full bg-brand opacity-20 blur-[100px]" />
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="relative"><div className="flex items-center gap-3">{typedProject.client_logo_url && <span aria-label={`${project.name} logo`} className="size-12 rounded-xl border border-white/10 bg-surface bg-contain bg-center bg-no-repeat" role="img" style={{ backgroundImage: `url(${typedProject.client_logo_url})` }} />}<div><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-soft">{typedProject.project_type === "retainer" ? "Retainer" : "New build"} · Agency delivery</p><div className="mt-2 flex flex-wrap gap-2"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusClasses[projectStatus]}`}>{statusLabels[projectStatus]}</span><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${riskClasses[projectRisk]}`}>{riskLabels[projectRisk]}</span></div></div></div><h1 className="mt-5 text-5xl leading-none sm:text-6xl">{project.name}</h1>{project.description && <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">{markdownToPlainText(project.description)}</p>}<div className="mt-6 flex flex-wrap gap-4 text-xs text-white/60">{<span className="flex items-center gap-1.5"><Users aria-hidden="true" className="size-3.5" />{memberships?.length ?? 0} members</span>}<span className="flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="size-3.5" />{sprintLabel}</span>{typedProject.repository_url && <a className="flex items-center gap-1.5 hover:text-white" href={typedProject.repository_url} rel="noreferrer" target="_blank"><Github aria-hidden="true" className="size-3.5" />Repository</a>}</div></div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-white/60">{boardTickets.length} tickets</span>
            {canCreateTicket && <TicketComposer canPlan={canManage} members={ticketMembers} projectId={project.id} />}
            {viewer.isAdmin && <DeleteProjectButton projectId={project.id} projectName={project.name} />}
          </div>
          </div>
        </div>

        <section aria-labelledby="up-next-heading" className="mt-8 animate-fade-up">
          <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-sm font-semibold" id="up-next-heading">Needs attention</h2><span className="text-xs text-slate-500">{upNext.length ? `${upNext.length} ticket${upNext.length === 1 ? "" : "s"}` : ""}</span></div>
          <NextActionList empty="Nothing is waiting on the team. Every ticket is moving." items={upNext} />
        </section>

        <div className="mt-10"><div className="mb-4"><p className="eyebrow">Delivery</p><h2 className="font-display mt-2 text-3xl leading-none">Task board</h2></div><KanbanBoard currentUserId={userId} moveRules={moveRules} projectId={project.id} tickets={boardTickets} today={new Date().toISOString().slice(0, 10)} /></div>

        <ProjectAnalytics activeTickets={activeTickets} audience={analyticsAudience} committedHours={committedHours} completedTickets={completedTickets} estimatedHours={estimatedHours} loggedHours={loggedHours} monthlyLabel={currentMonth.label} monthlyLoggedHours={monthlyLoggedHours} projectType={typedProject.project_type} retainerHours={baseRetainerHours === null ? null : baseRetainerHours + rolloverHours} rolloverHours={rolloverHours} sprintLabel={sprintLabel} sprintLoggedHours={sprintLoggedHours} />

        {canManage && <ProjectAdminSettings canManageAccess={userDirectoryAvailable} hourlyRate={typedProject.hourly_rate === null ? null : Number(typedProject.hourly_rate)} projectId={project.id} projectType={typedProject.project_type} repositoryUrl={typedProject.repository_url} retainerHours={project.retainer_hours === null ? null : Number(project.retainer_hours)} risk={projectRisk} rolloverCapHours={typedProject.rollover_cap_hours === null ? null : Number(typedProject.rollover_cap_hours)} rolloverEnabled={Boolean(typedProject.rollover_enabled)} selectedMemberIds={(memberships ?? []).map((membership) => membership.user_id)} sprintStartDate={typedProject.sprint_start_date} status={projectStatus} users={userOptions} />}

        <ArchivedTicketList projectId={project.id} tickets={archivedTickets} />
      </div>
    </main>
  );
}
