"use client";

import { useActionState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { respondToEstimateAction, type ProjectActionState } from "@/app/projects/actions";

const initialState: ProjectActionState = {};

export function InlineEstimateApproval({ projectId, ticketId, hours, isIncrease }: { projectId: string; ticketId: string; hours: number; isIncrease: boolean }) {
  const [state, action, pending] = useActionState(respondToEstimateAction, initialState);
  if (state.success) return <span className="inline-flex animate-scale-in items-center gap-1 text-xs font-semibold text-emerald-700" role="status"><CheckCircle2 aria-hidden="true" className="size-4" />Approved</span>;
  return (
    <form action={action} className="flex items-center gap-2">
      <input name="projectId" type="hidden" value={projectId} />
      <input name="ticketId" type="hidden" value={ticketId} />
      <input name="decision" type="hidden" value="approve" />
      <input name="estimateKind" type="hidden" value={isIncrease ? "increase" : "initial"} />
      {state.error && <span className="text-xs text-red-700" role="alert">{state.error}</span>}
      <button aria-label={`Approve ${hours.toFixed(1)} hour estimate`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-[background-color,transform] hover:bg-emerald-500 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 dark:text-ink" disabled={pending} type="submit">
        {pending ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <CheckCircle2 aria-hidden="true" className="size-3.5" />}Approve {hours.toFixed(1)}h
      </button>
    </form>
  );
}
