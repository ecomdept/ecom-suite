import { TICKET_STATUS_LABELS, CLIENT_TICKET_STATUS_LABELS } from "@/lib/projects/labels";
import { CheckCircle2, CircleDot, Clock3, Flag, History, PlusCircle, UserRound } from "lucide-react";

export type TicketActivityRow = {
  id: string;
  actor_id: string | null;
  event: string;
  from_value: string | null;
  to_value: string | null;
  created_at: string;
};

const approvalLabels: Record<string, string> = {
  draft: "Draft",
  pending: "Estimate sent for approval",
  approved: "Estimate approved",
  changes_requested: "Changes requested",
  uat_pending: "Sent for review",
  uat_approved: "Review approved",
};

const eventIcons = {
  created: PlusCircle,
  status_changed: CircleDot,
  approval_changed: CheckCircle2,
  assignee_changed: UserRound,
  priority_changed: Flag,
  due_date_changed: Clock3,
  estimate_changed: Clock3,
} as const;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value));
}

function describe(entry: TicketActivityRow, names: Map<string, string>, clientView: boolean) {
  const status: Record<string, string> = clientView ? CLIENT_TICKET_STATUS_LABELS : TICKET_STATUS_LABELS;
  const person = (id: string | null) => (id ? names.get(id) ?? "a team member" : "nobody");

  switch (entry.event) {
    case "created":
      return clientView ? "submitted this request" : "created the ticket";
    case "status_changed":
      return `moved it to ${status[entry.to_value ?? ""] ?? entry.to_value}`;
    case "approval_changed":
      return (approvalLabels[entry.to_value ?? ""] ?? entry.to_value ?? "").toLowerCase();
    case "assignee_changed":
      return entry.to_value ? `assigned it to ${person(entry.to_value)}` : "unassigned it";
    case "priority_changed":
      return `set priority to ${entry.to_value}`;
    case "due_date_changed":
      return entry.to_value ? `set the ${clientView ? "target" : "due"} date to ${formatDate(entry.to_value)}` : "cleared the due date";
    case "estimate_changed":
      return `changed the estimate from ${Number(entry.from_value ?? 0).toFixed(1)}h to ${Number(entry.to_value ?? 0).toFixed(1)}h`;
    default:
      return "updated the ticket";
  }
}

export function TicketActivity({
  entries,
  names,
  clientView,
}: {
  entries: TicketActivityRow[];
  names: Map<string, string>;
  clientView: boolean;
}) {
  return (
    <section aria-labelledby="activity-heading" className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-semibold" id="activity-heading">
        <History aria-hidden="true" className="size-4 text-slate-500" />
        {clientView ? "Request history" : "Activity"}
      </h2>
      {entries.length ? (
        <ol className="stagger mt-4 grid gap-4 border-l border-stone-200 pl-4">
          {entries.map((entry) => {
            const Icon = eventIcons[entry.event as keyof typeof eventIcons] ?? CircleDot;
            const actor = entry.actor_id ? names.get(entry.actor_id) ?? (clientView ? "Delivery team" : "Team member") : "System";
            return (
              <li className="relative animate-fade-up text-sm" key={entry.id}>
                <span className="absolute -left-[1.6rem] top-0.5 grid size-5 place-items-center rounded-full bg-surface text-slate-500 ring-1 ring-stone-200">
                  <Icon aria-hidden="true" className="size-3" />
                </span>
                <p className="leading-5 text-slate-700">
                  <span className="font-medium text-slate-950">{actor}</span> {describe(entry, names, clientView)}
                </p>
                <time className="mt-0.5 block text-xs text-slate-500" dateTime={entry.created_at}>{formatDateTime(entry.created_at)} UTC</time>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-slate-500">No activity recorded yet.</p>
      )}
    </section>
  );
}
