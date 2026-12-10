"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, Archive, ArrowLeft, ArrowRight, CalendarDays, GripVertical, Search, X } from "lucide-react";
import { NEXT_ACTION_TONE_CLASSES, PRIORITY_CLASSES, TICKET_TYPE_DETAILS, getNextAction, labelText } from "@/lib/projects/ticket-meta";
import { moveTicketAction } from "@/app/projects/actions";
import { Button } from "@/components/ui/button";
import { markdownToPlainText } from "@/components/ui/markdown-content";
import { cn } from "@/lib/utils";
import { TICKET_PRIORITIES, TICKET_TYPES, type TicketPriority, type TicketStatus, type TicketType } from "@/lib/projects/validation";
import { CONTRIBUTOR_MOVE_MESSAGE, ticketStatusLabel } from "@/lib/projects/labels";

export type BoardTicket = {
  id: string;
  title: string;
  description: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  ticket_type: TicketType;
  estimated_hours: number;
  logged_hours: number;
  created_at: string;
  due_date?: string | null;
  assignee_id?: string | null;
  assignee_name?: string | null;
  approval_status?: string | null;
  labels?: string[] | null;
  last_activity_at?: string | null;
};

/** all: managers; contributor: Backlog ⇄ In progress and archiving; none: read-only. */
export type BoardMoveRules = "all" | "contributor" | "none";

const columns: Array<{ status: TicketStatus; dot: string }> = [
  { status: "backlog", dot: "bg-slate-400" },
  { status: "pending_approval", dot: "bg-amber-500" },
  { status: "in_progress", dot: "bg-blue-500" },
  { status: "client_uat", dot: "bg-fuchsia-500" },
  { status: "ready_for_deploy", dot: "bg-cyan-500" },
  { status: "completed", dot: "bg-emerald-500" },
];


function canMove(rules: BoardMoveRules, from: TicketStatus, to: TicketStatus) {
  if (from === to || rules === "none") return false;
  if (rules === "all") return true;
  const flexible: TicketStatus[] = ["backlog", "in_progress"];
  return (flexible.includes(from) && flexible.includes(to)) || (from === "completed" && to === "archived");
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function formatDue(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function withViewTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (callback: () => void) => unknown };
  if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

export function KanbanBoard({ projectId, tickets, moveRules, clientView = false, currentUserId, today }: {
  projectId: string;
  tickets: BoardTicket[];
  moveRules: BoardMoveRules;
  clientView?: boolean;
  currentUserId?: string;
  /** ISO date from the server so overdue state matches between server and client renders. */
  today: string;
}) {
  const [overrides, setOverrides] = useState<Record<string, TicketStatus>>({});
  const [previousTickets, setPreviousTickets] = useState(tickets);
  const [draggedTicketId, setDraggedTicketId] = useState<string>();
  const [dropTarget, setDropTarget] = useState<TicketStatus>();
  const [moveError, setMoveError] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const [confirmArchiveId, setConfirmArchiveId] = useState<string>();
  const [query, setQuery] = useState("");
  const [assignee, setAssignee] = useState("all");
  const [priority, setPriority] = useState("all");
  const [type, setType] = useState("all");
  const [, startTransition] = useTransition();
  const boardRef = useRef<HTMLDivElement>(null);
  const interactive = moveRules !== "none";

  // Fresh server data replaces any optimistic positions.
  if (tickets !== previousTickets) {
    setPreviousTickets(tickets);
    setOverrides({});
  }

  const boardTickets = useMemo(
    () => tickets.map((ticket) => overrides[ticket.id] ? { ...ticket, status: overrides[ticket.id] } : ticket).filter((ticket) => ticket.status !== "archived"),
    [tickets, overrides],
  );

  const assignees = useMemo(() => {
    const names = new Map<string, string>();
    tickets.forEach((ticket) => { if (ticket.assignee_id) names.set(ticket.assignee_id, ticket.assignee_name || "Team member"); });
    return [...names.entries()].sort((left, right) => left[1].localeCompare(right[1]));
  }, [tickets]);

  const plainDescriptions = useMemo(
    () => new Map(tickets.map((ticket) => [ticket.id, markdownToPlainText(ticket.description ?? "")])),
    [tickets],
  );

  const term = query.trim().toLocaleLowerCase();
  /* Derived from the server-provided day so server and client render the same idle counts. */
  const now = Date.parse(`${today}T12:00:00Z`);
  const visibleTickets = boardTickets.filter((ticket) =>
    (!term || ticket.title.toLocaleLowerCase().includes(term) || (plainDescriptions.get(ticket.id) ?? "").toLocaleLowerCase().includes(term) || (ticket.labels ?? []).some((label) => label.includes(term)))
    && (assignee === "all" || (assignee === "mine" ? ticket.assignee_id === currentUserId : assignee === "unassigned" ? !ticket.assignee_id : ticket.assignee_id === assignee))
    && (priority === "all" || ticket.priority === priority)
    && (type === "all" || ticket.ticket_type === type));
  const dragged = draggedTicketId ? boardTickets.find((ticket) => ticket.id === draggedTicketId) : undefined;
  const filtersActive = Boolean(term) || assignee !== "all" || priority !== "all" || type !== "all";

  function columnLabel(status: TicketStatus) {
    return status === "archived" ? "Archive" : ticketStatusLabel(status, clientView);
  }

  function moveTicket(ticketId: string, status: TicketStatus, focusAfterMove = false) {
    const ticket = boardTickets.find((item) => item.id === ticketId);
    if (!ticket || ticket.status === status) return;
    if (!canMove(moveRules, ticket.status, status)) {
      setMoveError(CONTRIBUTOR_MOVE_MESSAGE);
      return;
    }

    setMoveError(undefined);
    setConfirmArchiveId(undefined);
    withViewTransition(() => setOverrides((current) => ({ ...current, [ticketId]: status })));
    setAnnouncement(`${ticket.title} moved to ${columnLabel(status)}.`);
    if (focusAfterMove) {
      requestAnimationFrame(() => boardRef.current?.querySelector<HTMLElement>(`[data-ticket-id="${ticketId}"] [data-ticket-link]`)?.focus());
    }

    startTransition(async () => {
      const rollback = () => withViewTransition(() => setOverrides((current) => {
        const next = { ...current };
        delete next[ticketId];
        return next;
      }));
      try {
        const formData = new FormData();
        formData.set("projectId", projectId);
        formData.set("ticketId", ticketId);
        formData.set("status", status);
        const result = await moveTicketAction(formData);
        if (!result.error) return;
        rollback();
        setMoveError(result.error);
        setAnnouncement(`${ticket.title} could not be moved. ${result.error}`);
      } catch {
        rollback();
        setMoveError("The ticket could not be moved. Please try again.");
      }
    });
  }

  const selectClass = "h-9 rounded-lg border border-stone-200 bg-surface px-2.5 text-sm text-slate-700 shadow-sm outline-none transition-colors hover:border-stone-300 focus-visible:ring-2 focus-visible:ring-pink-200";

  return (
    <section aria-label={clientView ? "Request status board" : "Project ticket board"}>
      <div className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <input aria-label="Filter tickets by text" className="h-9 w-full rounded-lg border border-stone-200 bg-surface pl-8 pr-3 text-sm shadow-sm outline-none transition-colors placeholder:text-slate-500 hover:border-stone-300 focus-visible:ring-2 focus-visible:ring-pink-200" onChange={(event) => setQuery(event.target.value)} placeholder={clientView ? "Filter requests…" : "Filter tickets…"} type="search" value={query} />
        </div>
        {!clientView && (
          <select aria-label="Filter by assignee" className={selectClass} onChange={(event) => setAssignee(event.target.value)} value={assignee}>
            <option value="all">Everyone</option>
            {currentUserId && <option value="mine">Assigned to me</option>}
            <option value="unassigned">Unassigned</option>
            {assignees.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
        <select aria-label="Filter by priority" className={selectClass} onChange={(event) => setPriority(event.target.value)} value={priority}>
          <option value="all">Any priority</option>
          {[...TICKET_PRIORITIES].reverse().map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
        </select>
        <select aria-label="Filter by type" className={selectClass} onChange={(event) => setType(event.target.value)} value={type}>
          <option value="all">Any type</option>
          {TICKET_TYPES.map((value) => <option key={value} value={value}>{TICKET_TYPE_DETAILS[value].label}</option>)}
        </select>
        {filtersActive && (
          <Button className="h-9 animate-fade-in text-slate-600" onClick={() => { setQuery(""); setAssignee("all"); setPriority("all"); setType("all"); }} size="sm" type="button" variant="ghost"><X aria-hidden="true" />Clear</Button>
        )}
        <p className="ml-auto text-xs text-slate-500" aria-live="polite">{filtersActive ? `${visibleTickets.length} of ${boardTickets.length} shown` : `${boardTickets.length} ${clientView ? "requests" : "tickets"}`}</p>
      </div>

      {interactive && <p className="mb-3 text-xs text-slate-500" id={`board-help-${projectId}`}>Drag cards between columns, or use each card’s arrow buttons with a keyboard or touch screen.</p>}
      {moveError && <p className="mb-3 animate-fade-up rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{moveError}</p>}
      <p aria-live="polite" className="sr-only">{announcement}</p>

      <div className="-mx-5 overflow-x-auto px-5 pb-3 sm:-mx-8 sm:px-8" ref={boardRef}>
        <div className="grid snap-x snap-mandatory auto-cols-[minmax(16.5rem,1fr)] grid-flow-col items-start gap-4 scroll-smooth">
          {columns.map((column, columnIndex) => {
            const columnTickets = visibleTickets.filter((ticket) => ticket.status === column.status);
            const isActiveTarget = dropTarget === column.status;
            const allowedTarget = dragged ? canMove(moveRules, dragged.status, column.status) : false;
            const label = ticketStatusLabel(column.status, clientView);

            return (
              <div
                aria-labelledby={`column-${projectId}-${column.status}`}
                className={cn(
                  "min-h-48 snap-start rounded-2xl border p-3 transition-[background-color,border-color,box-shadow] duration-200",
                  isActiveTarget && allowedTarget ? "border-pink-400 bg-pink-50 ring-2 ring-pink-200" : "border-stone-200 bg-stone-200/60",
                  dragged && !allowedTarget && dragged.status !== column.status && "opacity-60",
                )}
                key={column.status}
                onDragEnter={(event) => {
                  if (!interactive) return;
                  event.preventDefault();
                  setDropTarget(column.status);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget((current) => current === column.status ? undefined : current);
                }}
                onDragOver={(event) => {
                  if (!interactive) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = allowedTarget ? "move" : "none";
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const ticketId = event.dataTransfer.getData("text/plain") || draggedTicketId;
                  if (ticketId) moveTicket(ticketId, column.status);
                  setDraggedTicketId(undefined);
                  setDropTarget(undefined);
                }}
                role="group"
              >
                <div className="flex items-center justify-between px-1 pb-3 pt-1">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800" id={`column-${projectId}-${column.status}`}>
                    <span aria-hidden="true" className={`size-2 rounded-full ${column.dot}`} />{label}
                  </h3>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">{columnTickets.length}</span>
                </div>
                <ul className="grid gap-3">
                  {columnTickets.map((ticket) => {
                    const TypeIcon = TICKET_TYPE_DETAILS[ticket.ticket_type].icon;
                    const next = getNextAction(ticket, clientView, now);
                    const overdue = Boolean(ticket.due_date && ticket.due_date < today && ticket.status !== "completed");
                    const previousStatus = columns.slice(0, columnIndex).findLast((target) => canMove(moveRules, ticket.status, target.status))?.status;
                    const nextStatus = columns.slice(columnIndex + 1).find((target) => canMove(moveRules, ticket.status, target.status))?.status;
                    const canGoBack = Boolean(previousStatus);
                    const canGoForward = Boolean(nextStatus);
                    const canArchive = column.status === "completed" && canMove(moveRules, ticket.status, "archived");
                    const draggable = interactive && (canGoBack || canGoForward || canArchive || moveRules === "all");

                    return (
                      <li
                        aria-describedby={interactive ? `board-help-${projectId}` : undefined}
                        className={cn(
                          "group relative animate-fade-up rounded-xl border border-stone-200 bg-surface p-4 shadow-[0_1px_2px_rgba(23,23,23,.04)] transition-[box-shadow,border-color,opacity,transform] duration-200 hover:border-stone-300 hover:shadow-md",
                          draggable && "cursor-grab active:cursor-grabbing",
                          draggedTicketId === ticket.id && "scale-[0.98] opacity-40",
                        )}
                        data-ticket-id={ticket.id}
                        draggable={draggable}
                        key={ticket.id}
                        onDragEnd={() => {
                          setDraggedTicketId(undefined);
                          setDropTarget(undefined);
                        }}
                        onDragStart={(event) => {
                          if (!draggable) return;
                          setDraggedTicketId(ticket.id);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", ticket.id);
                        }}
                        style={{ viewTransitionName: `ticket-${ticket.id}` }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-1">
                            {draggable && <GripVertical aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500" />}
                            <Link className="rounded font-medium leading-5 text-slate-950 outline-none after:absolute after:inset-0 after:rounded-xl hover:text-pink-700 focus-visible:after:ring-2 focus-visible:after:ring-pink-400" data-ticket-link draggable={false} href={`/projects/${projectId}/tickets/${ticket.id}`}>
                              {ticket.title}
                            </Link>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${PRIORITY_CLASSES[ticket.priority]}`}>{ticket.priority}</span>
                        </div>
                        {ticket.description && <p className="mt-2 line-clamp-2 text-sm leading-5 text-slate-600">{plainDescriptions.get(ticket.id)}</p>}
                        {next.tone !== "done" && (
                          <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className={cn("rounded-md px-1.5 py-0.5 font-semibold ring-1", NEXT_ACTION_TONE_CLASSES[next.tone])}>{next.label}</span>
                            {next.stale && <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800"><AlertTriangle aria-hidden="true" className="size-3" />{next.idleDays}d idle</span>}
                          </p>
                        )}
                        {!clientView && (ticket.labels?.length ?? 0) > 0 && (
                          <ul aria-label="Labels" className="mt-2 flex flex-wrap gap-1">
                            {ticket.labels!.slice(0, 3).map((label) => <li className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600" key={label}>{labelText(label)}</li>)}
                            {ticket.labels!.length > 3 && <li className="px-1 text-[10px] text-slate-500">+{ticket.labels!.length - 3}</li>}
                          </ul>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                          <span className="inline-flex items-center gap-1"><TypeIcon aria-hidden="true" className="size-3" />{TICKET_TYPE_DETAILS[ticket.ticket_type].label}</span>
                          {ticket.due_date && (
                            <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5", overdue ? "bg-red-50 font-semibold text-red-700" : "bg-stone-100")}>
                              <CalendarDays aria-hidden="true" className="size-3" />{overdue ? "Overdue · " : ""}{formatDue(ticket.due_date)}
                            </span>
                          )}
                          {!clientView && (Number(ticket.estimated_hours) > 0 || Number(ticket.logged_hours) > 0) && (
                            <span className="tabular-nums">{Number(ticket.logged_hours).toFixed(1)} / {Number(ticket.estimated_hours).toFixed(1)}h</span>
                          )}
                        </div>

                        {(!clientView || interactive) && (
                          <div className="relative z-10 mt-3 flex items-center justify-between gap-3 border-t border-stone-100 pt-3">
                            {!clientView ? (
                              ticket.assignee_id ? (
                                <span className="flex min-w-0 items-center gap-2 text-xs text-slate-600">
                                  <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[10px] font-semibold text-white">{initials(ticket.assignee_name || "")}</span>
                                  <span className="truncate">{ticket.assignee_name || "Team member"}</span>
                                </span>
                              ) : <span className="text-xs text-slate-500">Unassigned</span>
                            ) : <span />}
                            {interactive && (
                              <div className="flex gap-1">
                                {canGoBack && previousStatus && <Button aria-label={`Move ${ticket.title} to ${columnLabel(previousStatus)}`} className="size-8" onClick={() => moveTicket(ticket.id, previousStatus, true)} size="icon" type="button" variant="ghost"><ArrowLeft aria-hidden="true" /></Button>}
                                {canGoForward && nextStatus && <Button aria-label={`Move ${ticket.title} to ${columnLabel(nextStatus)}`} className="size-8" onClick={() => moveTicket(ticket.id, nextStatus, true)} size="icon" type="button" variant="ghost"><ArrowRight aria-hidden="true" /></Button>}
                                {canArchive && (confirmArchiveId === ticket.id ? (
                                  <span className="flex animate-fade-in items-center gap-1">
                                    <Button autoFocus className="h-8 px-2 text-xs" onClick={() => moveTicket(ticket.id, "archived")} type="button">Archive</Button>
                                    <Button className="h-8 px-2 text-xs" onClick={() => setConfirmArchiveId(undefined)} type="button" variant="ghost">Cancel</Button>
                                  </span>
                                ) : (
                                  <Button aria-label={`Archive ${ticket.title}`} className="size-8" onClick={() => setConfirmArchiveId(ticket.id)} size="icon" title="Archive ticket" type="button" variant="ghost"><Archive aria-hidden="true" /></Button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {columnTickets.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                    {filtersActive ? "No matches" : clientView ? "Nothing here yet" : isActiveTarget && allowedTarget ? "Release to move here" : "No tickets"}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
