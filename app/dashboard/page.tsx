import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarClock, CalendarDays, CheckCircle2, Clock3, FolderKanban, Gauge, Hourglass, ListChecks, ShieldCheck, Sparkles, UserPlus, UserX } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { InviteUserForm } from "@/components/dashboard/invite-user-form";
import { AdminUserList } from "@/components/dashboard/admin-user-list";
import { ClientMonthlyReport } from "@/components/dashboard/client-sprint-report";
import { ArchivedTicketList } from "@/components/projects/archived-ticket-list";
import { KanbanBoard, type BoardTicket } from "@/components/projects/kanban-board";
import { TicketComposer } from "@/components/projects/ticket-composer";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHero } from "@/components/ui/page-hero";
import { StatCard } from "@/components/ui/stat-card";
import { getViewer } from "@/lib/auth/viewer";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { getMonthWindow, getRecentMonthWindows } from "@/lib/projects/months";
import { isTicketPriority, isTicketStatus, isTicketType, type TicketStatus } from "@/lib/projects/validation";
import { cn } from "@/lib/utils";
import { InlineEstimateApproval } from "@/components/dashboard/inline-estimate-approval";
import { ClientProgress } from "@/components/projects/client-progress";
import { NextActionList, rankNextActions } from "@/components/projects/next-action-list";
import { Disclosure } from "@/components/ui/disclosure";
import { clientProgressIndex, getNextAction, NEXT_ACTION_TONE_CLASSES } from "@/lib/projects/ticket-meta";
import { ticketStatusLabel } from "@/lib/projects/labels";

export const metadata = { title: "Dashboard" };
export const instant = false;

type DailyHours = { project_id: string; hours: number; work_date: string };

const riskLabels = { on_track: "On track", at_risk: "At risk", off_track: "Off track" } as const;
const riskClasses = { on_track: "bg-emerald-50 text-emerald-700", at_risk: "bg-amber-50 text-amber-800", off_track: "bg-red-50 text-red-700" } as const;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export default async function DashboardPage() {
  const viewer = await getViewer();
  const { supabase, id: userId, isClient, isManager } = viewer;
  const today = new Date().toISOString().slice(0, 10);
  const weekAhead = addDays(today, 7);
  const currentMonth = getMonthWindow();
  const previousMonth = getMonthWindow(new Date(), -1);
  const reportMonths = getRecentMonthWindows(6);

  const hoursRequest = isClient || isManager
    ? supabase.rpc("get_project_daily_time_totals", { period_start: isClient ? reportMonths[0].start : previousMonth.start, period_end: currentMonth.endExclusive })
    : Promise.resolve({ data: [] as DailyHours[] });
  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, description, project_type, retainer_hours, status, risk, rollover_enabled, rollover_cap_hours")
    .order("created_at", { ascending: false });
  const projectIds = (projects ?? []).map((project) => project.id);
  const clientProject = isClient ? projects?.[0] : null;

  // Only the client board and archive render descriptions and archived tickets.
  let ticketQuery = supabase
    .from("tickets")
    .select("id, project_id, title, description, status, priority, ticket_type, approval_status, due_date, assignee_id, estimated_hours, logged_hours, created_at, updated_at, labels, last_activity_at, previous_estimated_hours")
    .in("project_id", projectIds)
    .order("created_at", { ascending: false });
  if (!isClient) ticketQuery = ticketQuery.neq("status", "archived");

  const stepsRequest = isClient
    ? Promise.resolve({ data: [] as Array<{ id: string; title: string; subtask_type: string; ticket_id: string; due_date: string | null }> })
    : supabase.from("ticket_subtasks").select("id, title, subtask_type, ticket_id, due_date").eq("assignee_id", userId).eq("is_completed", false).order("created_at", { ascending: true }).limit(12);
  const [{ data: tickets }, { data: timeEntries }, { data: committedHoursResult }, { data: mySteps }] = projectIds.length
    ? await Promise.all([
        ticketQuery,
        hoursRequest,
        clientProject ? supabase.rpc("get_project_committed_hours", { target_project_id: clientProject.id }) : Promise.resolve({ data: 0 }),
        stepsRequest,
      ])
    : [{ data: [] }, { data: [] }, { data: 0 }, { data: [] }];

  const projectById = new Map((projects ?? []).map((project) => [project.id, project]));
  const hoursByProject = Map.groupBy((timeEntries ?? []) as DailyHours[], (entry) => entry.project_id);
  const sumHours = (projectId: string, start: string, endExclusive: string) =>
    (hoursByProject.get(projectId) ?? []).reduce((total, entry) => entry.work_date >= start && entry.work_date < endExclusive ? total + Number(entry.hours) : total, 0);
  const isOverdue = (ticket: { due_date: string | null }) => Boolean(ticket.due_date && ticket.due_date < today);
  const visibleTickets = (tickets ?? []).filter((ticket) => ticket.status !== "archived");
  const activeTickets = visibleTickets.filter((ticket) => ticket.status !== "completed");
  const completedTickets = visibleTickets.filter((ticket) => ticket.status === "completed");
  const overdueTickets = activeTickets.filter(isOverdue);

  function retainerFor(project: NonNullable<typeof projects>[number]) {
    const base = Number(project.retainer_hours ?? 0);
    const previousUsed = Math.max(0, sumHours(project.id, previousMonth.start, previousMonth.endExclusive));
    const unused = Math.max(0, base - previousUsed);
    const rollover = project.rollover_enabled ? Math.min(unused, project.rollover_cap_hours === null ? unused : Number(project.rollover_cap_hours)) : 0;
    const used = Math.max(0, sumHours(project.id, currentMonth.start, currentMonth.endExclusive));
    return { allocation: base + rollover, used };
  }

  if (isClient) {
    const retainer = clientProject?.project_type === "retainer" ? retainerFor(clientProject) : null;
    const committedHours = Math.max(0, Number(committedHoursResult ?? 0));
    const remainingRetainer = retainer ? Math.max(0, retainer.allocation - retainer.used - committedHours) : 0;
    const clientTickets = (tickets ?? []).filter((ticket) => ticket.project_id === clientProject?.id);
    const awaitingApproval = clientTickets.filter((ticket) => ticket.approval_status === "pending" || ticket.approval_status === "uat_pending");
    const inFlight = clientTickets
      .filter((ticket) => isTicketStatus(ticket.status) && ticket.status !== "archived" && ticket.status !== "completed")
      .map((ticket) => ({ ticket: { ...ticket, status: ticket.status as TicketStatus }, next: getNextAction({ ...ticket, status: ticket.status as TicketStatus }, true) }))
      .slice(0, 6);
    const monthPoints = clientProject ? reportMonths.map((month) => ({
      label: month.shortLabel,
      used: sumHours(clientProject.id, month.start, month.endExclusive),
      capacity: Number(clientProject.retainer_hours ?? 0),
    })) : [];
    // Clients receive only the fields their board renders; costs and assignees stay on the server.
    const boardTickets: BoardTicket[] = clientTickets
      .filter((ticket) => ticket.status !== "archived" && isTicketStatus(ticket.status) && isTicketPriority(ticket.priority) && isTicketType(ticket.ticket_type))
      .map((ticket) => ({
        id: ticket.id,
        title: ticket.title,
        description: ticket.description,
        status: ticket.status,
        priority: ticket.priority,
        ticket_type: ticket.ticket_type,
        estimated_hours: 0,
        logged_hours: 0,
        created_at: ticket.created_at,
        due_date: ticket.due_date,
        approval_status: ticket.approval_status,
      }));
    const archivedTickets = clientTickets.filter((ticket) => ticket.status === "archived").map((ticket) => ({
      id: ticket.id,
      title: ticket.title,
      archivedAt: ticket.updated_at,
      estimatedHours: Number(ticket.estimated_hours ?? 0),
      loggedHours: 0,
    }));

    return (
      <main className="min-h-svh bg-canvas text-slate-950">
        <AppHeader />
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
          <PageHero
            actions={<span className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-xs text-white/70"><CalendarDays aria-hidden="true" className="size-4" />Client</span>}
            description="Request work, approve estimates, and see exactly where every request stands."
            eyebrow={<><Sparkles aria-hidden="true" className="size-4" />Client workroom</>}
            title={`Welcome, ${viewer.firstName}.`}
          />

          {clientProject ? (
            <>
              {awaitingApproval.length > 0 && (
                <section aria-labelledby="approvals-heading" className="mt-8 animate-fade-up overflow-hidden rounded-2xl border border-amber-200 bg-amber-50 shadow-sm">
                  <div className="flex items-center gap-3 border-b border-amber-200/70 px-5 py-4 sm:px-7">
                    <span className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-800"><Hourglass aria-hidden="true" className="size-4" /></span>
                    <div>
                      <h2 className="font-semibold text-amber-950" id="approvals-heading">Waiting on you</h2>
                      <p className="text-xs text-amber-900/80">{awaitingApproval.length === 1 ? "One request needs" : `${awaitingApproval.length} requests need`} your decision before work can continue.</p>
                    </div>
                  </div>
                  <ul className="stagger divide-y divide-amber-200/70">
                    {awaitingApproval.map((ticket) => (
                      <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:px-7" key={ticket.id}>
                        <Link className="group min-w-0 flex-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring" href={`/projects/${ticket.project_id}/tickets/${ticket.id}`}>
                          <span className="block truncate text-sm font-semibold text-amber-950 group-hover:text-pink-700">{ticket.title}</span>
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-amber-900/80">{ticket.approval_status === "pending" ? (ticket.previous_estimated_hours === null ? "Estimate ready for your approval" : `Revised from ${Number(ticket.previous_estimated_hours).toFixed(1)}h`) : "Delivered work ready for your review"} · <span className="font-semibold text-pink-700">{ticket.approval_status === "pending" ? "See details" : "Start review"}</span><ArrowRight aria-hidden="true" className="size-3 transition-transform group-hover:translate-x-0.5" /></span>
                        </Link>
                        {ticket.approval_status === "pending" && <InlineEstimateApproval hours={Number(ticket.estimated_hours)} isIncrease={ticket.previous_estimated_hours !== null} projectId={ticket.project_id} ticketId={ticket.id} />}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section aria-label="Account delivery summary" className="stagger mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <StatCard icon={FolderKanban} label="Workspace" tone="dark" value={<span className="text-xl">{clientProject.name}</span>} />
                <StatCard icon={ListChecks} label="Active requests" tone="info" value={activeTickets.length} />
                <StatCard icon={CheckCircle2} label="Delivered" tone="success" value={completedTickets.length} />
                <StatCard hint={retainer ? `${retainer.used.toFixed(1)}h used · ${committedHours.toFixed(1)}h approved` : undefined} icon={Gauge} label="Retainer available this month" tone="brand" value={retainer && retainer.allocation > 0 ? `${remainingRetainer.toFixed(1)}h` : "—"} />
              </section>

              <section className="mt-10 animate-fade-up rounded-2xl border border-stone-200 bg-surface p-6 shadow-sm">
                <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pink-600">{clientProject.project_type === "retainer" ? "Retainer workspace" : "New build workspace"}</p>
                    <h2 className="font-display mt-2 text-3xl">{clientProject.name}</h2>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{clientProject.description || "Submit requests, follow approvals, and review delivery from one shared workspace."}</p>
                  </div>
                  <TicketComposer clientRequest projectId={clientProject.id} />
                </div>
              </section>
              {inFlight.length > 0 && (
                <section aria-labelledby="progress-heading" className="mt-10 animate-fade-up">
                  <div className="mb-4"><p className="eyebrow">At a glance</p><h2 className="font-display mt-2 text-3xl" id="progress-heading">Where your requests stand</h2></div>
                  <ul className="stagger grid gap-3 md:grid-cols-2">
                    {inFlight.map(({ ticket, next }) => (
                      <li key={ticket.id}>
                        <Link className="card-lift block rounded-2xl border border-stone-200 bg-surface p-4 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" href={`/projects/${ticket.project_id}/tickets/${ticket.id}`}>
                          <span className="flex items-start justify-between gap-3"><span className="line-clamp-2 text-sm font-semibold">{ticket.title}</span><span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1", NEXT_ACTION_TONE_CLASSES[next.tone])}>{next.label}</span></span>
                          <span className="mt-1 block text-xs text-slate-500">{ticketStatusLabel(ticket.status, true)}{ticket.due_date ? ` · Target ${formatDate(ticket.due_date)}` : ""}</span>
                          <span className="mt-4 block"><ClientProgress index={clientProgressIndex(ticket)} /></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {clientProject.project_type === "retainer" && <Disclosure className="mt-8" icon={<Gauge aria-hidden="true" className="size-4 text-pink-600" />} meta="Last 6 months" title="Monthly usage report"><ClientMonthlyReport points={monthPoints} /></Disclosure>}
              <section className="mt-10">
                <div className="mb-5"><p className="eyebrow">Request workflow</p><h2 className="font-display mt-2 text-3xl">Delivery board</h2><p className="mt-2 text-sm text-slate-500">Track requests from submission and estimate approval through review and delivery.</p></div>
                <KanbanBoard clientView moveRules="none" projectId={clientProject.id} tickets={boardTickets} today={today} />
              </section>
              <ArchivedTicketList clientView projectId={clientProject.id} tickets={archivedTickets} />
            </>
          ) : (
            <div className="mt-10 rounded-2xl border border-dashed border-stone-300 bg-surface">
              <EmptyState description="Your agency contact will connect your account when the workspace is ready." icon={FolderKanban} title="No workspace assigned yet" />
            </div>
          )}
        </div>
      </main>
    );
  }

  const assignedToMe = activeTickets
    .filter((ticket) => ticket.assignee_id === userId)
    .sort((left, right) => (left.due_date ?? "9999").localeCompare(right.due_date ?? "9999"));
  const dueThisWeek = assignedToMe.filter((ticket) => ticket.due_date && ticket.due_date >= today && ticket.due_date <= weekAhead);
  const unassignedTickets = activeTickets.filter((ticket) => !ticket.assignee_id);
  const activeProjects = (projects ?? []).filter((project) => project.status === "active");
  const typedActive = activeTickets.flatMap((ticket) => isTicketStatus(ticket.status) ? [{ ...ticket, status: ticket.status as TicketStatus }] : []);
  const nextById = new Map(typedActive.map((ticket) => [ticket.id, getNextAction(ticket, false)]));
  const triage = isManager ? rankNextActions(typedActive.flatMap((ticket) => {
    const action = nextById.get(ticket.id)!;
    const flags = [!ticket.assignee_id && "Unassigned", isOverdue(ticket) && "Overdue"].filter(Boolean);
    const needsManager = (action.owner === "manager" && action.tone === "action") || action.stale || flags.length > 0;
    return needsManager ? [{ id: ticket.id, href: `/projects/${ticket.project_id}/tickets/${ticket.id}`, title: ticket.title, context: [projectById.get(ticket.project_id)?.name ?? "Project", ...flags].join(" · "), action }] : [];
  })).slice(0, 8) : [];
  const ticketTitleById = new Map(typedActive.map((ticket) => [ticket.id, ticket]));
  const handedToMe = (mySteps ?? []).flatMap((step) => {
    const ticket = ticketTitleById.get(step.ticket_id);
    return ticket ? [{ ...step, ticket }] : [];
  }).slice(0, 6);
  const workloadByAssignee = isManager ? [...Map.groupBy(typedActive.filter((ticket) => ticket.assignee_id), (ticket) => ticket.assignee_id!).entries()].map(([assigneeId, assigned]) => ({
    assigneeId,
    tickets: assigned.length,
    remaining: assigned.reduce((total, ticket) => total + Math.max(0, Number(ticket.estimated_hours ?? 0) - Number(ticket.logged_hours ?? 0)), 0),
  })).sort((left, right) => right.remaining - left.remaining) : [];
  const { data: workloadProfiles } = workloadByAssignee.length
    ? await supabase.from("profiles").select("id, full_name").in("id", workloadByAssignee.map((row) => row.assigneeId))
    : { data: [] as { id: string; full_name: string | null }[] };
  const workloadNames = new Map((workloadProfiles ?? []).map((profile) => [profile.id, profile.full_name || "Team member"]));
  const ticketsByProject = Map.groupBy(activeTickets, (ticket) => ticket.project_id);
  const portfolio = isManager ? activeProjects.map((project) => {
    const projectTickets = ticketsByProject.get(project.id) ?? [];
    const retainer = project.project_type === "retainer" ? retainerFor(project) : null;
    return {
      ...project,
      open: projectTickets.length,
      overdue: projectTickets.filter(isOverdue).length,
      waitingOnClient: projectTickets.filter((ticket) => ticket.status === "pending_approval" || ticket.status === "client_uat").length,
      burn: retainer && retainer.allocation > 0 ? Math.round((retainer.used / retainer.allocation) * 100) : null,
      used: retainer?.used ?? null,
      allocation: retainer?.allocation ?? null,
    };
  }).sort((left, right) => right.overdue - left.overdue || (right.burn ?? 0) - (left.burn ?? 0)) : [];

  return (
    <main className="min-h-svh bg-canvas text-slate-950">
      <AppHeader />
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <PageHero
          actions={<span className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-xs text-white/70">{viewer.isAdmin ? <ShieldCheck aria-hidden="true" className="size-4 text-brand" /> : <CalendarDays aria-hidden="true" className="size-4" />}{viewer.roles.length ? viewer.roles.map((role) => ROLE_LABELS[role]).join(" · ") : "Role pending"}</span>}
          description={isManager ? "Portfolio health, what needs attention, and where the team should move work forward." : "Your assigned work, what is due next, and anything that needs a hand."}
          eyebrow={<><Sparkles aria-hidden="true" className="size-4" />{isManager ? "Delivery command center" : "Your focus"}</>}
          title={`Welcome, ${viewer.firstName}.`}
        />

        <section aria-label="Delivery summary" className="stagger mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard href="/my-tasks" icon={ListChecks} label="My active work" linkLabel="Open my tasks" tone="dark" value={assignedToMe.length} />
          <StatCard hint={dueThisWeek.length ? "Assigned to you, next 7 days" : "Nothing due in the next 7 days"} icon={CalendarClock} label="Due this week" tone={dueThisWeek.length ? "warning" : "default"} value={dueThisWeek.length} />
          <StatCard hint="Across your projects" icon={AlertTriangle} label="Overdue" tone={overdueTickets.length ? "danger" : "default"} value={overdueTickets.length} />
          {isManager
            ? <StatCard hint="Waiting for an owner" icon={UserX} label="Unassigned" value={unassignedTickets.length} />
            : <StatCard href="/projects" icon={FolderKanban} label="Active projects" linkLabel="Open portfolio" value={activeProjects.length} />}
        </section>

        {isManager && (
          <section aria-labelledby="portfolio-heading" className="mt-10 animate-fade-up overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-stone-100 px-5 py-5 sm:px-7">
              <div><h2 className="text-lg font-semibold" id="portfolio-heading">Portfolio health</h2><p className="mt-1 text-sm text-slate-500">{activeProjects.length} active {activeProjects.length === 1 ? "project" : "projects"} · {currentMonth.label} retainer burn</p></div>
              <Link className="group inline-flex items-center gap-1 text-sm font-medium text-pink-600 hover:text-pink-500" href="/projects">All projects<ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
            </div>
            {portfolio.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[42rem] text-left text-sm">
                  <thead className="bg-stone-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-5 py-3 font-medium sm:px-7" scope="col">Project</th><th className="px-3 py-3 font-medium" scope="col">Risk</th><th className="px-3 py-3 text-right font-medium" scope="col">Open</th><th className="px-3 py-3 text-right font-medium" scope="col">Overdue</th><th className="px-3 py-3 text-right font-medium" scope="col">With client</th><th className="px-5 py-3 font-medium sm:px-7" scope="col">Retainer burn</th></tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {portfolio.map((project) => {
                      const risk = project.risk as keyof typeof riskLabels;
                      const burnTone = project.burn === null ? "" : project.burn > 100 ? "bg-red-500" : project.burn > 85 ? "bg-amber-500" : "bg-emerald-500";
                      return (
                        <tr className="transition-colors hover:bg-stone-50/70" key={project.id}>
                          <th className="px-5 py-3.5 font-medium sm:px-7" scope="row"><Link className="hover:text-pink-700" href={`/projects/${project.id}`}>{project.name}</Link><span className="mt-0.5 block text-xs font-normal text-slate-500">{project.project_type === "retainer" ? "Retainer" : "New build"}</span></th>
                          <td className="px-3 py-3.5"><span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", riskClasses[risk] ?? riskClasses.on_track)}>{riskLabels[risk] ?? "On track"}</span></td>
                          <td className="px-3 py-3.5 text-right tabular-nums">{project.open}</td>
                          <td className={cn("px-3 py-3.5 text-right tabular-nums", project.overdue && "font-semibold text-red-700")}>{project.overdue}</td>
                          <td className="px-3 py-3.5 text-right tabular-nums">{project.waitingOnClient}</td>
                          <td className="px-5 py-3.5 sm:px-7">
                            {project.burn === null ? <span className="text-xs text-slate-500">—</span> : (
                              <div className="flex items-center gap-3">
                                <div aria-hidden="true" className="h-1.5 w-24 overflow-hidden rounded-full bg-stone-100"><div className={cn("h-full origin-left animate-grow-x rounded-full", burnTone)} style={{ width: `${Math.min(100, project.burn)}%` }} /></div>
                                <span className="text-xs tabular-nums text-slate-600">{project.burn}% · {project.used?.toFixed(1)}/{project.allocation?.toFixed(0)}h</span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState icon={FolderKanban} title="No active projects" description="Projects marked active appear here with their health." />}
          </section>
        )}

        <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(20rem,.8fr)]">
          <section aria-labelledby="next-work-heading" className="animate-fade-up overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm">
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-5 sm:px-7"><div><h2 className="text-lg font-semibold" id="next-work-heading">My next work</h2><p className="mt-1 text-sm text-slate-500">Assigned items ordered by due date.</p></div><Clock3 aria-hidden="true" className="size-5 text-pink-600" /></div>
            {assignedToMe.length ? (
              <ul className="stagger divide-y divide-stone-100">
                {assignedToMe.slice(0, 6).map((ticket) => (
                  <li key={ticket.id}>
                    <Link className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-stone-50 sm:px-7" href={`/projects/${ticket.project_id}/tickets/${ticket.id}`}>
                      <span className="min-w-0"><span className="block truncate text-sm font-semibold group-hover:text-pink-600">{ticket.title}</span><span className="mt-1 block text-xs text-slate-500">{projectById.get(ticket.project_id)?.name ?? "Project"}</span></span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {nextById.get(ticket.id) && <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1", NEXT_ACTION_TONE_CLASSES[nextById.get(ticket.id)!.tone])}>{nextById.get(ticket.id)!.label}</span>}
                        <span className={cn("text-xs", isOverdue(ticket) ? "font-semibold text-red-600" : "text-slate-500")}>{ticket.due_date ? `${isOverdue(ticket) ? "Overdue · " : ""}${formatDate(ticket.due_date)}` : "No due date"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState description="No active tickets are assigned to you." icon={CheckCircle2} iconClassName="text-emerald-500" title="You’re caught up" />}
          </section>

          {isManager ? (
            <section aria-labelledby="attention-heading" className="animate-fade-up [animation-delay:80ms]">
              <div className="mb-3 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-amber-50 text-amber-700"><AlertTriangle aria-hidden="true" className="size-4" /></span><div><h2 className="font-semibold" id="attention-heading">Triage</h2><p className="mt-0.5 text-xs text-slate-500">Estimates to send, unassigned, overdue or stalled work.</p></div></div>
              <NextActionList empty="Nothing needs a manager right now." items={triage} />
            </section>
          ) : (
            <section aria-labelledby="handed-heading" className="animate-fade-up overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm [animation-delay:80ms]">
              <div className="flex items-center gap-3 border-b border-stone-100 px-5 py-5"><span className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-700"><ListChecks aria-hidden="true" className="size-4" /></span><div><h2 className="font-semibold" id="handed-heading">Handed to me</h2><p className="mt-0.5 text-xs text-slate-500">Open workflow steps assigned to you.</p></div></div>
              {handedToMe.length ? (
                <ul className="stagger divide-y divide-stone-100">
                  {handedToMe.map((step) => (
                    <li key={step.id}>
                      <Link className="block px-5 py-4 transition-colors hover:bg-stone-50" href={`/projects/${step.ticket.project_id}/tickets/${step.ticket.id}#work`}>
                        <span className="flex items-start justify-between gap-3"><span className="line-clamp-2 text-sm font-medium">{step.title}</span><span className="shrink-0 rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-blue-700">{step.subtask_type === "general" ? "Task" : step.subtask_type.toUpperCase()}</span></span>
                        <span className="mt-1 block truncate text-xs text-slate-500">{step.ticket.title} · {projectById.get(step.ticket.project_id)?.name ?? "Project"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-10 text-center text-sm text-slate-500">No steps are waiting on you.</p>}
            </section>
          )}
        </div>

        {isManager && workloadByAssignee.length > 0 && (
          <section aria-labelledby="workload-heading" className="mt-10 animate-fade-up rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold" id="workload-heading">Team workload</h2><p className="mt-1 text-sm text-slate-500">Open estimated hours not yet logged, per person. The bar marks a 40-hour week.</p></div></div>
            <ul className="stagger mt-5 grid gap-4 sm:grid-cols-2">
              {workloadByAssignee.map((row) => {
                const percent = Math.min(100, (row.remaining / 40) * 100);
                const tone = row.remaining > 40 ? "bg-red-500" : row.remaining > 30 ? "bg-amber-500" : "bg-emerald-500";
                return (
                  <li key={row.assigneeId}>
                    <div className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium">{workloadNames.get(row.assigneeId) ?? "Team member"}</span><span className="shrink-0 tabular-nums text-xs text-slate-500">{row.remaining.toFixed(1)}h · {row.tickets} {row.tickets === 1 ? "ticket" : "tickets"}</span></div>
                    <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100"><div className={cn("progress-fill h-full rounded-full", tone)} style={{ width: `${Math.max(percent, 2)}%` }} /></div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {viewer.isAdmin && (
          <>
            <details className="group mt-10 overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-5 font-semibold marker:hidden sm:px-7"><span className="grid size-9 place-items-center rounded-xl bg-pink-50 text-pink-600"><UserPlus aria-hidden="true" className="size-4" /></span>People and access administration<ArrowRight aria-hidden="true" className="ml-auto size-4 text-slate-500 transition-transform duration-200 group-open:rotate-90" /></summary>
              <div className="animate-fade-up border-t border-stone-100 p-5 sm:p-7"><div className="mb-5"><h2 className="font-semibold">Invite a team member or client</h2><p className="mt-1 text-sm text-slate-500">Assign their role before sending the secure account invitation.</p></div><InviteUserForm /></div>
            </details>
            <AdminUserList />
          </>
        )}
      </div>
    </main>
  );
}
