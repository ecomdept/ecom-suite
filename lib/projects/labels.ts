import type { TicketStatus } from "@/lib/projects/validation";

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  backlog: "Backlog",
  pending_approval: "Pending approval",
  in_progress: "In progress",
  client_uat: "Client UAT",
  ready_for_deploy: "Ready for deploy",
  completed: "Completed",
  archived: "Archived",
};

export const CLIENT_TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  backlog: "Submitted",
  pending_approval: "Awaiting your approval",
  in_progress: "In delivery",
  client_uat: "Ready for your review",
  ready_for_deploy: "Ready to deploy",
  completed: "Delivered",
  archived: "Archived",
};

export function ticketStatusLabel(status: TicketStatus, clientView: boolean) {
  return (clientView ? CLIENT_TICKET_STATUS_LABELS : TICKET_STATUS_LABELS)[status];
}

export const CONTRIBUTOR_MOVE_MESSAGE = "Developers and designers can move work between Backlog and In progress. Approval, UAT and deployment move through each ticket’s workflow steps.";
