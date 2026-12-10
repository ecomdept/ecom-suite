import { Bug, FileText, RefreshCw, Sparkles, type LucideIcon } from "lucide-react";
import type { TicketPriority, TicketStatus, TicketType } from "@/lib/projects/validation";

export const TICKET_TYPE_DETAILS: Record<TicketType, { label: string; clientLabel: string; hint: string; icon: LucideIcon; classes: string }> = {
  bug: {
    label: "Bug",
    clientLabel: "Something is broken",
    hint: "An error, broken layout or anything not working as it should.",
    icon: Bug,
    classes: "bg-red-50 text-red-700",
  },
  new_feature: {
    label: "New feature",
    clientLabel: "Something new",
    hint: "A new section, page, integration or capability.",
    icon: Sparkles,
    classes: "bg-pink-50 text-pink-700",
  },
  feature_update: {
    label: "Feature update",
    clientLabel: "Change something existing",
    hint: "Adjust how an existing page or feature looks or behaves.",
    icon: RefreshCw,
    classes: "bg-blue-50 text-blue-700",
  },
  content_update: {
    label: "Content update",
    clientLabel: "Content or settings",
    hint: "Copy, images, banners, menus or app settings. Usually quick.",
    icon: FileText,
    classes: "bg-emerald-50 text-emerald-700",
  },
};

export const PRIORITY_CLASSES: Record<TicketPriority, string> = {
  low: "bg-stone-100 text-slate-600",
  medium: "bg-amber-50 text-amber-800",
  high: "bg-red-50 text-red-700",
};

export const CLIENT_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: "Flexible",
  medium: "Normal",
  high: "Time-sensitive",
};

export function labelText(label: string) {
  return label.replace(/-/g, " ");
}

export type NextActionOwner = "manager" | "assignee" | "client" | "none";
export type NextActionTone = "action" | "waiting" | "progress" | "done";

export type NextAction = {
  label: string;
  owner: NextActionOwner;
  tone: NextActionTone;
  /** Days since the ticket last moved; drives stale and "waiting" badges. */
  idleDays: number;
  stale: boolean;
};

export type NextActionTicket = {
  status: TicketStatus;
  approval_status?: string | null;
  estimated_hours: number | string | null;
  last_activity_at?: string | null;
  labels?: string[] | null;
};

const DAY = 24 * 60 * 60 * 1000;

export function idleDaysSince(value: string | null | undefined, now = Date.now()) {
  if (!value) return 0;
  return Math.max(0, Math.floor((now - new Date(value).getTime()) / DAY));
}

/** The single next step for a ticket, phrased for the person reading it. */
export function getNextAction(ticket: NextActionTicket, clientView: boolean, now = Date.now()): NextAction {
  const idleDays = idleDaysSince(ticket.last_activity_at, now);
  const approval = ticket.approval_status ?? "draft";
  const estimate = Number(ticket.estimated_hours ?? 0);
  const make = (label: string, owner: NextActionOwner, tone: NextActionTone, staleAfter: number): NextAction => ({
    label,
    owner,
    tone,
    idleDays,
    stale: staleAfter > 0 && idleDays >= staleAfter,
  });

  if (ticket.status === "archived") return make("Archived", "none", "done", 0);
  if (ticket.status === "completed") return make(clientView ? "Delivered" : "Delivered · archive when ready", "none", "done", 0);

  if (approval === "pending" || ticket.status === "pending_approval") {
    return clientView
      ? make("Approve the estimate", "client", "action", 0)
      : make("Waiting on client approval", "client", "waiting", 3);
  }
  if (approval === "uat_pending" || ticket.status === "client_uat") {
    return clientView
      ? make("Review the delivery", "client", "action", 0)
      : make("Waiting on client review", "client", "waiting", 3);
  }
  if (approval === "changes_requested") {
    return clientView
      ? make("We are revising the estimate", "manager", "progress", 0)
      : make("Revise the estimate", "manager", "action", 2);
  }
  if (approval === "uat_approved" || ticket.status === "ready_for_deploy") {
    return clientView
      ? make("Approved · going live soon", "assignee", "progress", 0)
      : make("Deploy to production", "assignee", "action", 2);
  }
  if (ticket.status === "in_progress") {
    return clientView
      ? make("In delivery", "assignee", "progress", 0)
      : make("Build and hand off to QA", "assignee", "progress", 7);
  }

  const clientRequest = ticket.labels?.includes("client-request") ?? false;
  if (approval === "draft" && estimate === 0) {
    return clientView
      ? make("We are reviewing your request", "manager", "progress", 0)
      : make(clientRequest ? "Estimate the request" : "Estimate and plan", "manager", "action", 2);
  }
  if (approval === "draft" && clientRequest) {
    return clientView
      ? make("Estimate on its way", "manager", "progress", 0)
      : make("Send the estimate to the client", "manager", "action", 2);
  }
  return clientView
    ? make("Scheduled for delivery", "assignee", "progress", 0)
    : make("Start development", "assignee", "action", 5);
}

export const NEXT_ACTION_TONE_CLASSES: Record<NextActionTone, string> = {
  action: "bg-brand/10 text-brand ring-brand/20",
  waiting: "bg-amber-50 text-amber-800 ring-amber-200",
  progress: "bg-blue-50 text-blue-700 ring-blue-200",
  done: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

export const CLIENT_PROGRESS_STEPS = ["Submitted", "Estimated", "In delivery", "Your review", "Live"] as const;

export function clientProgressIndex(ticket: Pick<NextActionTicket, "status" | "approval_status">) {
  const approval = ticket.approval_status ?? "draft";
  if (ticket.status === "completed" || ticket.status === "archived") return 4;
  if (ticket.status === "ready_for_deploy" || approval === "uat_approved") return 3;
  if (ticket.status === "client_uat" || approval === "uat_pending") return 3;
  if (ticket.status === "in_progress" || approval === "approved") return 2;
  if (approval === "pending" || approval === "changes_requested" || ticket.status === "pending_approval") return 1;
  return 0;
}
