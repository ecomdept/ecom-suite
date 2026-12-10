import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Clock3, ExternalLink, GitBranch, Globe, History, Link2, MessageSquare, Monitor, Palette, Sparkles, Tag, Target, UserRound } from "lucide-react";
import { CLIENT_PRIORITY_LABELS, NEXT_ACTION_TONE_CLASSES, PRIORITY_CLASSES, TICKET_TYPE_DETAILS, clientProgressIndex, getNextAction, labelText } from "@/lib/projects/ticket-meta";
import { Disclosure } from "@/components/ui/disclosure";
import { ClientProgress } from "@/components/projects/client-progress";
import { TicketAttachments, type TicketAttachmentView } from "@/components/projects/ticket-attachments";
import { cn } from "@/lib/utils";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { CommentForm } from "@/components/projects/comment-form";
import { ArchiveTicketButton } from "@/components/projects/archive-ticket-button";
import { SubtaskSection } from "@/components/projects/subtask-section";
import { TicketDetailsForm } from "@/components/projects/ticket-details-form";
import { TicketUsageForm } from "@/components/projects/ticket-usage-form";
import { TicketWorkflowPanel } from "@/components/projects/ticket-workflow-panel";
import { Button } from "@/components/ui/button";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { TicketAnalysisPanel } from "@/components/projects/ticket-analysis-panel";
import { getViewer } from "@/lib/auth/viewer";
import { ticketStatusLabel } from "@/lib/projects/labels";
import { TicketActivity, type TicketActivityRow } from "@/components/projects/ticket-activity";
import type { TicketAnalysisRow } from "@/lib/ai/ticket-analysis/types";
import { isTicketPriority, isTicketStatus, isTicketType } from "@/lib/projects/validation";

export const instant = false;


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function getInitials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function safeUrl(value: string | null) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? value : null;
  } catch {
    return null;
  }
}

function renderCommentContent(content: string, memberNames: string[]) {
  if (!memberNames.length) return content;
  const escapedNames = memberNames
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escapedNames.length) return content;
  const mentionPattern = new RegExp(`(@(?:${escapedNames.join("|")}))`, "g");
  return content.split(mentionPattern).map((part, index) => part.startsWith("@")
    ? <span className="rounded bg-pink-50 px-1 font-medium text-pink-700" key={`${part}-${index}`}>{part}</span>
    : part);
}

export default async function TicketPage({ params }: { params: Promise<{ projectId: string; ticketId: string }> }) {
  const { projectId, ticketId } = await params;
  const viewer = await getViewer();
  const { supabase } = viewer;
  const [projectResult, ticketResult, commentsResult, activityResult, subtasksResult, membershipsResult, analysisResult, attachmentsResult] = await Promise.all([
    supabase.from("projects").select("id, name, hourly_rate").eq("id", projectId).maybeSingle(),
    supabase.from("tickets").select("id, project_id, title, description, status, priority, ticket_type, acceptance_criteria, reproduction_steps, expected_behavior, actual_behavior, affected_platforms, reference_url, preview_url, repository_url, design_url, dev_notes, assignee_id, due_date, estimated_hours, logged_hours, billable_amount, created_by, created_at, updated_at, work_category, approval_status, previous_estimated_hours, client_summary, labels, page_url, environment, business_impact, needed_by, needed_by_reason, last_activity_at").eq("id", ticketId).eq("project_id", projectId).maybeSingle(),
    supabase.from("ticket_comments").select("id, user_id, content, created_at, is_internal").eq("ticket_id", ticketId).order("created_at", { ascending: true }),
    supabase.from("ticket_activity").select("id, actor_id, event, from_value, to_value, created_at").eq("ticket_id", ticketId).order("created_at", { ascending: false }).limit(30),
    supabase.from("ticket_subtasks").select("id, title, description, is_completed, due_date, assignee_id, estimated_hours, logged_hours, created_at, subtask_type, is_internal, dev_pr_url, dev_preview_url, dev_notes").eq("ticket_id", ticketId).order("created_at", { ascending: true }),
    supabase.from("project_members").select("user_id").eq("project_id", projectId),
    supabase.from("ticket_ai_analyses").select("id, ticket_id, project_id, status, repo_owner, repo_name, git_ref, commit_sha, result, error_message, model, author_name, created_by, created_at, completed_at").eq("ticket_id", ticketId).eq("status", "complete").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("ticket_attachments").select("id, storage_path, file_name, uploaded_by").eq("ticket_id", ticketId).order("created_at", { ascending: true }),
  ]);
  const project = projectResult.data;
  const comments = commentsResult.data;
  const activity = (activityResult.data ?? []) as TicketActivityRow[];
  const subtasks = subtasksResult.data;
  const memberships = membershipsResult.data;
  const analysis = (analysisResult.data as TicketAnalysisRow | null) ?? null;
  const ticket = ticketResult.data;

  if (!project || !ticket || !isTicketStatus(ticket.status) || !isTicketPriority(ticket.priority) || !isTicketType(ticket.ticket_type)) notFound();

  const profileIds = [...new Set([...(memberships ?? []).map((membership) => membership.user_id), ...(comments ?? []).map((comment) => comment.user_id), ...(subtasks ?? []).map((subtask) => subtask.assignee_id), ticket.created_by, ticket.assignee_id, ...activity.flatMap((entry) => [entry.actor_id, entry.event === "assignee_changed" ? entry.to_value : null])].filter((id): id is string => typeof id === "string"))];
  const attachmentRows = attachmentsResult.data ?? [];
  const [{ data: profiles }, { data: signed }] = await Promise.all([
    profileIds.length ? supabase.from("profiles").select("id, full_name").in("id", profileIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    attachmentRows.length ? supabase.storage.from("ticket-attachments").createSignedUrls(attachmentRows.map((row) => row.storage_path), 60 * 60) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
  ]);
  const signedByPath = new Map((signed ?? []).flatMap((entry) => entry.path && entry.signedUrl ? [[entry.path, entry.signedUrl] as const] : []));
  const profileById = new Map((profiles ?? []).flatMap((profile) => profile.full_name ? [[profile.id, profile.full_name] as const] : []));
  const members = (memberships ?? []).map((membership) => ({ id: membership.user_id, name: profileById.get(membership.user_id) || `Member ${membership.user_id.slice(0, 8)}` }));
  const canManage = viewer.isManager;
  const canWork = viewer.isAgency;
  const isClient = viewer.isClient;
  const typeDetail = TICKET_TYPE_DETAILS[ticket.ticket_type];
  const TypeIcon = typeDetail.icon;
  const ticketKey = `${project.name.split(/\s+/).map((word: string) => word[0]).join("").slice(0, 4).toUpperCase() || "TASK"}-${ticket.id.slice(0, 6).toUpperCase()}`;
  const assigneeName = ticket.assignee_id ? profileById.get(ticket.assignee_id) || "Project member" : "Unassigned";
  const reporterName = ticket.created_by ? profileById.get(ticket.created_by) || "Project member" : "Deleted user";
  const memberNames = members.map((member) => member.name);
  const subtaskLoggedHours = (subtasks ?? []).reduce((total, subtask) => total + Number(subtask.logged_hours ?? 0), 0);
  const totalLoggedHours = Number(ticket.logged_hours ?? 0) + subtaskLoggedHours;
  const clientFeedbackItems = (subtasks ?? []).filter((subtask) => !subtask.is_internal && subtask.title === "Client feedback");
  const attachments: TicketAttachmentView[] = attachmentRows.map((row) => ({ id: row.id, name: row.file_name, path: row.storage_path, url: signedByPath.get(row.storage_path) ?? null, canDelete: row.uploaded_by === viewer.id || canManage }));
  const nextAction = getNextAction(ticket, isClient);
  const ownerName = { manager: isClient ? "Delivery team" : "Project manager", assignee: isClient ? "Delivery team" : assigneeName, client: isClient ? "You" : "Client", none: null }[nextAction.owner];
  const labels: string[] = ticket.labels ?? [];
  const pageUrl = safeUrl(ticket.page_url);
  const context = [
    pageUrl && { icon: Globe, label: "Page", value: <a className="break-all font-medium text-pink-600 hover:underline" href={pageUrl} rel="noreferrer" target="_blank">{pageUrl.replace(/^https?:\/\//, "")}</a> },
    ticket.environment && { icon: Monitor, label: "Device and browser", value: ticket.environment },
    ticket.business_impact && { icon: Target, label: "Business impact", value: ticket.business_impact },
    ticket.needed_by && { icon: CalendarDays, label: "Needed by", value: <>{formatDate(ticket.needed_by)}{ticket.needed_by_reason && <span className="text-slate-500"> · {ticket.needed_by_reason}</span>}</> },
  ].filter((item) => !!item);
  const references = [
    { label: "Reference", url: safeUrl(ticket.reference_url), icon: Link2 },
    { label: "Delivery preview", url: safeUrl(ticket.preview_url), icon: ExternalLink },
    ...(!isClient ? [{ label: "GitHub", url: safeUrl(ticket.repository_url), icon: GitBranch }] : []),
    { label: "Design", url: safeUrl(ticket.design_url), icon: Palette },
  ].filter((reference) => reference.url);

  return (
    <main className="min-h-svh bg-canvas text-slate-950">
      <AppHeader />
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <Button asChild className="-ml-3 text-slate-500" variant="ghost"><Link href={isClient ? "/dashboard" : `/projects/${projectId}`}><ArrowLeft aria-hidden="true" />Back to {isClient ? "dashboard" : project.name}</Link></Button>
        <header className="relative mt-4 animate-fade-up overflow-hidden rounded-[2rem] bg-ink px-6 py-8 text-white shadow-[0_24px_70px_rgba(23,23,23,.14)] sm:px-9 sm:py-10">
          <div className="absolute -right-14 -top-20 size-60 rounded-full bg-brand opacity-20 blur-[80px]" />
          <div className="relative flex flex-wrap items-center gap-2 text-xs"><span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium ${typeDetail.classes}`}><TypeIcon aria-hidden="true" className="size-3.5" />{typeDetail.label}</span><span className="font-mono font-medium text-white/55">{ticketKey}</span><span className="text-white/20">/</span><span className="text-white/60">{project.name}</span></div>
          <h1 className="relative mt-5 max-w-4xl text-4xl leading-[1.05] sm:text-5xl">{ticket.title}</h1>
          {!isClient && labels.length > 0 && <ul aria-label="Labels" className="relative mt-4 flex flex-wrap gap-1.5">{labels.map((label) => <li className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs text-white/80" key={label}><Tag aria-hidden="true" className="size-3" />{labelText(label)}</li>)}</ul>}
          <p className="relative mt-4 text-xs text-white/60">Created {formatDateTime(ticket.created_at)} UTC · Updated {formatDateTime(ticket.updated_at)} UTC</p>
          {isClient && <div className="relative mt-6 max-w-xl rounded-xl bg-surface p-4 text-slate-950"><ClientProgress index={clientProgressIndex(ticket)} /></div>}
        </header>

        <section aria-label="Next step" className="z-30 mt-4 flex animate-fade-up flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-stone-200 bg-surface/90 px-4 py-3 shadow-sm backdrop-blur [animation-delay:80ms] sm:px-5 lg:sticky lg:top-[5.25rem]">
          <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium">{ticketStatusLabel(ticket.status, isClient)}</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1", NEXT_ACTION_TONE_CLASSES[nextAction.tone])}><Sparkles aria-hidden="true" className="size-3.5" />{nextAction.tone === "done" ? nextAction.label : `Next: ${nextAction.label}`}</span>
          {ownerName && <span className="text-sm text-slate-500">Owner <span className="font-medium text-slate-950">{ownerName}</span></span>}
          {nextAction.stale && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"><AlertTriangle aria-hidden="true" className="size-3.5" />Idle {nextAction.idleDays} days</span>}
          {nextAction.tone === "action" && <a className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-white transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-brand" href={nextAction.owner === "assignee" && !isClient ? "#work" : "#next-step"}>Go to step<ArrowRight aria-hidden="true" className="size-4" /></a>}
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="stagger grid min-w-0 content-start gap-7 [&>*]:animate-fade-up">
            <article className="overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm">
              {context.length > 0 && <dl className="grid gap-4 border-b border-stone-100 bg-stone-50/60 p-5 text-sm sm:grid-cols-2 sm:p-7">{context.map((item) => <div className="min-w-0" key={item.label}><dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><item.icon aria-hidden="true" className="size-3.5" />{item.label}</dt><dd className="mt-1.5">{item.value}</dd></div>)}</dl>}
              {(ticket.description || ticket.ticket_type !== "bug") && <div className="p-5 sm:p-7"><h2 className="text-sm font-semibold">Description</h2><div className="mt-3">{ticket.description ? <MarkdownContent content={ticket.description} /> : <p className="text-sm text-slate-500">No description provided.</p>}</div></div>}
              {ticket.ticket_type === "bug" ? (
                <div className="grid gap-6 border-t border-stone-100 p-5 first:border-t-0 sm:p-7">
                  {ticket.affected_platforms.length > 0 && <div><h2 className="text-sm font-semibold">Affected platforms</h2><div className="mt-3 flex flex-wrap gap-2">{ticket.affected_platforms.map((platform: string) => <span className="rounded-md bg-red-50 px-2.5 py-1 text-xs font-medium capitalize text-red-700" key={platform}>{platform}</span>)}</div></div>}
                  {ticket.reproduction_steps && <div><h2 className="text-sm font-semibold">Steps to reproduce</h2><div className="mt-3"><MarkdownContent content={ticket.reproduction_steps} /></div></div>}
                  {(ticket.expected_behavior || ticket.actual_behavior) && <div className="grid gap-5 sm:grid-cols-2">{ticket.expected_behavior && <div className="rounded-xl bg-emerald-50/70 p-4"><h2 className="text-sm font-semibold text-emerald-900">Expected behavior</h2><MarkdownContent className="mt-2 text-emerald-950/80" content={ticket.expected_behavior} /></div>}{ticket.actual_behavior && <div className="rounded-xl bg-red-50/70 p-4"><h2 className="text-sm font-semibold text-red-900">Actual behavior</h2><MarkdownContent className="mt-2 text-red-950/80" content={ticket.actual_behavior} /></div>}</div>}
                </div>
              ) : ticket.acceptance_criteria && <div className="border-t border-stone-100 p-5 sm:p-7"><h2 className="text-sm font-semibold">Desired outcome</h2><MarkdownContent className="mt-3" content={ticket.acceptance_criteria} /></div>}
              {((!isClient && ticket.dev_notes) || references.length > 0) && <div className="grid gap-6 border-t border-stone-100 bg-slate-50/60 p-5 sm:p-7">{references.length > 0 && <div><h2 className="text-sm font-semibold">Links and references</h2><div className="mt-3 flex flex-wrap gap-2">{references.map((reference) => <a className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-surface px-3 py-2 text-sm font-medium text-pink-600 hover:border-pink-200" href={reference.url ?? undefined} key={reference.label} rel="noreferrer" target="_blank"><reference.icon aria-hidden="true" className="size-4" />{reference.label}<ExternalLink aria-hidden="true" className="size-3" /></a>)}</div></div>}{!isClient && ticket.dev_notes && <div><h2 className="text-sm font-semibold">Development notes</h2><div className="mt-3 rounded-xl bg-slate-950 p-4"><MarkdownContent className="text-slate-200" content={ticket.dev_notes} /></div></div>}</div>}
            </article>

            {ticket.client_summary && <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-sm sm:p-7" aria-labelledby="client-summary-heading"><h2 className="text-sm font-semibold text-emerald-900" id="client-summary-heading">Summary</h2><MarkdownContent className="mt-3 text-emerald-950/80" content={ticket.client_summary} /></section>}

            <TicketAttachments attachments={attachments} ticketId={ticketId} />
            {canManage && <TicketDetailsForm members={members} projectId={projectId} ticket={ticket} ticketId={ticketId} />}
            <div className="scroll-mt-44 empty:hidden" id="next-step"><TicketWorkflowPanel approvalStatus={ticket.approval_status ?? "draft"} canManage={canManage} estimatedHours={Number(ticket.estimated_hours)} isClient={isClient} previousEstimatedHours={ticket.previous_estimated_hours === null ? null : Number(ticket.previous_estimated_hours)} projectId={projectId} ticketId={ticketId} workCategory={ticket.work_category ?? null} /></div>
            {!isClient && <div className="scroll-mt-44" id="work"><SubtaskSection canWork={canWork} members={members} projectId={projectId} subtasks={subtasks ?? []} ticketDevNotes={ticket.dev_notes} ticketId={ticketId} ticketPreviewUrl={ticket.preview_url} ticketRepositoryUrl={ticket.repository_url} /></div>}
            {!isClient && <Disclosure icon={<Sparkles aria-hidden="true" className="size-4 text-pink-600" />} meta={analysis ? "Analysis ready" : "Not run"} title="AI analysis"><TicketAnalysisPanel analysis={analysis} canManage={canManage} clientSummary={ticket.client_summary} projectId={projectId} ticketId={ticketId} /></Disclosure>}
            {isClient && clientFeedbackItems.length > 0 && <section className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm sm:p-7"><h2 className="text-lg font-semibold">UAT feedback history</h2><p className="mt-1 text-sm text-slate-500">Feedback previously sent back to the delivery team.</p><div className="mt-5 grid gap-3">{clientFeedbackItems.map((feedback) => <article className="rounded-xl border border-stone-200 bg-slate-50 p-4" key={feedback.id}><MarkdownContent content={feedback.description ?? "No feedback details provided."}/></article>)}</div></section>}

            <section aria-labelledby="comments-heading" className="overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm">
              <div className="flex items-center justify-between border-b border-stone-100 px-5 py-5 sm:px-7"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-pink-50 text-pink-600"><MessageSquare aria-hidden="true" className="size-4" /></span><h2 className="text-lg font-semibold" id="comments-heading">{isClient ? "Project conversation" : "Activity and comments"}</h2></div><span className="text-sm text-slate-500">{comments?.length ?? 0}</span></div>
              <div className="divide-y divide-slate-100">{comments?.length ? comments.map((comment) => { const authorName = comment.user_id ? profileById.get(comment.user_id) || "Team member" : "Deleted user"; return <article className={`flex gap-3 px-5 py-5 sm:gap-4 sm:px-7 ${comment.is_internal ? "bg-amber-50/70" : ""}`} key={comment.id}><span className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${comment.is_internal ? "bg-amber-100 text-amber-800" : "bg-pink-50 text-pink-700"}`}>{getInitials(authorName) || "?"}</span><div className="min-w-0 flex-1"><div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{authorName}</h3>{comment.is_internal && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">Internal note</span>}</div><time className="text-xs text-slate-500" dateTime={comment.created_at}>{formatDateTime(comment.created_at)} UTC</time></div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{renderCommentContent(comment.content, memberNames)}</p></div></article>; }) : <div className="px-5 py-10 text-center text-sm text-slate-500 sm:px-7">No comments yet. Start the conversation below.</div>}</div>
              <div className="border-t border-stone-100 bg-slate-50/60 p-5 sm:p-7"><CommentForm canCreateInternalNote={canWork} members={members} projectId={projectId} ticketId={ticketId} /></div>
            </section>
          </div>

          <aside className="grid content-start gap-5 animate-fade-in lg:sticky lg:top-40 lg:self-start">
            <section className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm" aria-label="Ticket details">
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-pink-50 px-2.5 py-1 text-xs font-medium text-pink-700">{ticketStatusLabel(ticket.status, isClient)}</span><span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${PRIORITY_CLASSES[ticket.priority]}`}>{isClient ? CLIENT_PRIORITY_LABELS[ticket.priority] : `${ticket.priority} priority`}</span></div>
              <dl className="mt-5 grid gap-5 text-sm">{!isClient && <div><dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500"><UserRound aria-hidden="true" className="size-3.5" />Assignee</dt><dd className="mt-2 font-medium">{assigneeName}</dd></div>}<div><dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500"><UserRound aria-hidden="true" className="size-3.5" />{isClient ? "Requested by" : "Reporter"}</dt><dd className="mt-2 font-medium">{reporterName}</dd></div><div><dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500"><CalendarDays aria-hidden="true" className="size-3.5" />{isClient ? "Target date" : "Due date"}</dt><dd className="mt-2 font-medium">{ticket.due_date ? formatDate(ticket.due_date) : isClient ? "To be confirmed" : "Not set"}</dd></div></dl>
              <dl className={`mt-6 grid gap-2 border-t border-stone-100 pt-5 text-center ${isClient ? "grid-cols-1" : canManage ? "grid-cols-3" : "grid-cols-2"}`}><div><dt className="text-[10px] uppercase tracking-wide text-slate-500">Estimate</dt><dd className="mt-1 text-sm font-semibold">{Number(ticket.estimated_hours).toFixed(1)}h</dd></div>{!isClient && <div><dt className="text-[10px] uppercase tracking-wide text-slate-500">Logged</dt><dd className="mt-1 text-sm font-semibold">{totalLoggedHours.toFixed(1)}h</dd></div>}{canManage && <div><dt className="text-[10px] uppercase tracking-wide text-slate-500">Billable</dt><dd className="mt-1 text-sm font-semibold">USD {(totalLoggedHours * Number(project.hourly_rate ?? 0)).toLocaleString(undefined, { maximumFractionDigits: 0 })}</dd></div>}</dl>
              {canWork && ticket.status === "completed" && <ArchiveTicketButton projectId={projectId} ticketId={ticketId} ticketTitle={ticket.title} />}
            </section>
            {canManage && <Disclosure icon={<Clock3 aria-hidden="true" className="size-4 text-pink-600" />} meta={`${totalLoggedHours.toFixed(1)}h`} title="Usage tracking"><section className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm" aria-label="Ticket usage management"><TicketUsageForm directLoggedHours={Number(ticket.logged_hours)} hourlyRate={project.hourly_rate === null ? null : Number(project.hourly_rate)} subtaskLoggedHours={subtaskLoggedHours} projectId={projectId} ticketId={ticketId} /></section></Disclosure>}
            <Disclosure icon={<History aria-hidden="true" className="size-4 text-slate-500" />} meta={activity.length} title="History"><TicketActivity clientView={isClient} entries={activity} names={profileById} /></Disclosure>
          </aside>
        </div>
      </div>
    </main>
  );
}
