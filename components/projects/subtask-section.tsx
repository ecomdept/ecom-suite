"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Circle, Clock3, Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import {
  createSubtaskAction,
  deleteSubtaskAction,
  setSubtaskCompletionAction,
  updateSubtaskAction,
  type ProjectActionState,
} from "@/app/projects/actions";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import type { TicketMemberOption } from "@/components/projects/create-ticket-form";
import { DevCompletionDialog } from "@/components/projects/dev-completion-dialog";

type Subtask = {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  assignee_id: string | null;
  is_completed: boolean;
  estimated_hours: number;
  logged_hours: number;
  subtask_type?: "general" | "dev" | "qa" | "deploy";
  is_internal?: boolean;
  dev_pr_url?: string | null;
  dev_preview_url?: string | null;
  dev_notes?: string | null;
};

const initialState: ProjectActionState = {};

function formatDueDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function HiddenIds({ projectId, ticketId, subtaskId }: { projectId: string; ticketId: string; subtaskId: string }) {
  return (
    <>
      <input name="projectId" type="hidden" value={projectId} />
      <input name="ticketId" type="hidden" value={ticketId} />
      <input name="subtaskId" type="hidden" value={subtaskId} />
    </>
  );
}

function SubtaskRow({ subtask, projectId, ticketId, members, memberNames, canWork, ticketPreviewUrl, ticketRepositoryUrl, ticketDevNotes }: {
  subtask: Subtask;
  projectId: string;
  ticketId: string;
  members: TicketMemberOption[];
  memberNames: Map<string, string>;
  canWork: boolean;
  ticketPreviewUrl?: string | null;
  ticketRepositoryUrl?: string | null;
  ticketDevNotes?: string | null;
}) {
  const [toggleState, toggleAction, toggling] = useActionState(setSubtaskCompletionAction, initialState);
  const [updateState, updateAction, saving] = useActionState(updateSubtaskAction, initialState);
  const [deleteState, deleteAction, deleting] = useActionState(deleteSubtaskAction, initialState);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const editRef = useRef<HTMLDetailsElement>(null);
  const error = toggleState.error ?? updateState.error ?? deleteState.error;
  const completed = toggling ? !subtask.is_completed : subtask.is_completed;

  useEffect(() => {
    if (updateState.success && editRef.current) editRef.current.open = false;
  }, [updateState]);

  return (
    <article className={`flex scroll-mt-6 items-start gap-3 px-5 py-4 transition-opacity sm:px-7 ${deleting ? "opacity-50" : ""}`} id={`subtask-${subtask.id}`}>
      {canWork && subtask.subtask_type === "dev" && !subtask.is_completed ? (
        <DevCompletionDialog devNotes={subtask.dev_notes ?? ticketDevNotes} previewUrl={subtask.dev_preview_url ?? ticketPreviewUrl} projectId={projectId} pullRequestUrl={subtask.dev_pr_url ?? ticketRepositoryUrl} subtaskId={subtask.id} ticketId={ticketId} title={subtask.title} />
      ) : canWork ? (
        <form action={toggleAction}>
          <HiddenIds projectId={projectId} subtaskId={subtask.id} ticketId={ticketId} />
          <input name="isCompleted" type="hidden" value={String(!subtask.is_completed)} />
          <button aria-label={subtask.is_completed ? `Mark ${subtask.title} incomplete` : `Mark ${subtask.title} complete`} className="mt-0.5 rounded-full text-slate-500 transition-colors hover:text-emerald-600 disabled:opacity-60" disabled={toggling} type="submit">
            {completed ? <CheckCircle2 aria-hidden="true" className="size-5 animate-scale-in text-emerald-500" /> : <Circle aria-hidden="true" className="size-5" />}
          </button>
        </form>
      ) : subtask.is_completed ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 text-emerald-500" /> : <Circle aria-hidden="true" className="mt-0.5 size-5 text-slate-300" />}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className={`text-sm font-medium transition-colors ${completed ? "text-slate-500 line-through" : "text-slate-900"}`}>{subtask.title}</h3>
          {subtask.is_internal && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">Internal</span>}
        </div>
        {subtask.description && <MarkdownContent className="mt-1 text-xs leading-5 text-slate-500" content={subtask.description} />}
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
          {subtask.assignee_id && <span>{memberNames.get(subtask.assignee_id) || "Project member"}</span>}
          {subtask.due_date && <span className="flex items-center gap-1"><CalendarDays aria-hidden="true" className="size-3" />Due {formatDueDate(subtask.due_date)}</span>}
          <span className="flex items-center gap-1"><Clock3 aria-hidden="true" className="size-3" />{Number(subtask.estimated_hours).toFixed(1)}h estimated · {Number(subtask.logged_hours).toFixed(1)}h logged</span>
        </div>
        {subtask.subtask_type === "dev" && (subtask.dev_pr_url || subtask.dev_preview_url || subtask.dev_notes) && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
            <div className="flex flex-wrap gap-3">
              {subtask.dev_pr_url && <a className="font-medium text-pink-600 hover:text-pink-500" href={subtask.dev_pr_url} rel="noreferrer" target="_blank">Pull request</a>}
              {subtask.dev_preview_url && <a className="font-medium text-pink-600 hover:text-pink-500" href={subtask.dev_preview_url} rel="noreferrer" target="_blank">Preview</a>}
            </div>
            {subtask.dev_notes && <MarkdownContent className="mt-2 text-xs text-slate-600" content={subtask.dev_notes} />}
          </div>
        )}
        {error && <div className="mt-3"><FormMessage error={error} /></div>}
      </div>

      {canWork && (
        <div className="flex items-center">
          <details className="relative" ref={editRef}>
            <summary className="grid size-9 cursor-pointer list-none place-items-center rounded-md text-slate-500 hover:bg-stone-100 hover:text-slate-700" title="Edit subtask"><Pencil aria-hidden="true" className="size-4" /><span className="sr-only">Edit {subtask.title}</span></summary>
            <form action={updateAction} className="absolute right-0 z-20 mt-2 grid w-[min(28rem,calc(100vw-3rem))] origin-top-right animate-scale-in gap-3 rounded-xl border border-stone-200 bg-surface p-4 shadow-xl">
              <HiddenIds projectId={projectId} subtaskId={subtask.id} ticketId={ticketId} />
              <div className="space-y-1.5"><Label htmlFor={`edit-subtask-title-${subtask.id}`}>Title</Label><Input defaultValue={subtask.title} id={`edit-subtask-title-${subtask.id}`} maxLength={200} minLength={2} name="title" required /></div>
              <div className="space-y-1.5"><Label htmlFor={`edit-subtask-description-${subtask.id}`}>Description</Label><RichTextEditor defaultValue={subtask.description ?? ""} id={`edit-subtask-description-${subtask.id}`} maxLength={2000} minHeight="min-h-20" name="description" /></div>
              <div className="space-y-1.5"><Label htmlFor={`edit-subtask-assignee-${subtask.id}`}>Assignee</Label><select className="flex h-10 w-full rounded-md border border-input bg-surface px-3 text-sm" defaultValue={subtask.assignee_id ?? ""} id={`edit-subtask-assignee-${subtask.id}`} name="assigneeId"><option value="">Unassigned</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor={`edit-subtask-due-${subtask.id}`}>Due date</Label><DatePicker defaultValue={subtask.due_date ?? ""} id={`edit-subtask-due-${subtask.id}`} name="dueDate" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor={`edit-subtask-estimate-${subtask.id}`}>Estimate</Label><Input defaultValue={subtask.estimated_hours} id={`edit-subtask-estimate-${subtask.id}`} min="0" name="estimatedHours" step="0.25" type="number" /></div>
                <div className="space-y-1.5"><Label htmlFor={`edit-subtask-logged-${subtask.id}`}>Logged</Label><Input defaultValue={subtask.logged_hours} id={`edit-subtask-logged-${subtask.id}`} min="0" name="loggedHours" step="0.25" type="number" /></div>
              </div>
              <Button disabled={saving} size="sm" type="submit">{saving ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}{saving ? "Saving…" : "Save subtask"}</Button>
            </form>
          </details>
          {confirmingDelete ? (
            <form action={deleteAction} className="flex animate-fade-in items-center gap-1">
              <HiddenIds projectId={projectId} subtaskId={subtask.id} ticketId={ticketId} />
              <Button autoFocus className="h-8 bg-red-600 px-2.5 text-xs hover:bg-red-500" disabled={deleting} type="submit">{deleting ? "Deleting…" : "Delete"}</Button>
              <Button className="h-8 px-2.5 text-xs" onClick={() => setConfirmingDelete(false)} type="button" variant="ghost">Cancel</Button>
            </form>
          ) : (
            <Button aria-label={`Delete ${subtask.title}`} className="text-slate-500 hover:text-red-600" onClick={() => setConfirmingDelete(true)} size="icon" title="Delete subtask" type="button" variant="ghost"><Trash2 aria-hidden="true" /></Button>
          )}
        </div>
      )}
    </article>
  );
}

export function SubtaskSection({ projectId, ticketId, subtasks, members, canWork, ticketPreviewUrl, ticketRepositoryUrl, ticketDevNotes }: { projectId: string; ticketId: string; subtasks: Subtask[]; members: TicketMemberOption[]; canWork: boolean; ticketPreviewUrl?: string | null; ticketRepositoryUrl?: string | null; ticketDevNotes?: string | null }) {
  const [state, formAction, pending] = useActionState(createSubtaskAction, initialState);
  const completed = subtasks.filter((subtask) => subtask.is_completed).length;
  const memberNames = new Map(members.map((member) => [member.id, member.name]));
  const progress = subtasks.length ? Math.round((completed / subtasks.length) * 100) : 0;

  return (
    <section aria-labelledby="subtasks-heading" className="rounded-2xl border border-stone-200 bg-surface shadow-sm">
      <div className="border-b border-stone-100 px-5 py-5 sm:px-7">
        <div className="flex items-center justify-between gap-4"><div><h2 className="text-lg font-semibold" id="subtasks-heading">Subtasks</h2><p className="mt-1 text-xs text-slate-500">{completed} of {subtasks.length} completed</p></div><span className="text-sm font-semibold tabular-nums text-slate-600">{progress}%</span></div>
        <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-stone-100"><div className="h-full origin-left rounded-full bg-emerald-500 transition-[width] duration-500 ease-out-expo" style={{ width: `${progress}%` }} /></div>
      </div>

      <div className="divide-y divide-slate-100">
        {subtasks.map((subtask) => (
          <SubtaskRow canWork={canWork} key={subtask.id} memberNames={memberNames} members={members} projectId={projectId} subtask={subtask} ticketDevNotes={ticketDevNotes} ticketId={ticketId} ticketPreviewUrl={ticketPreviewUrl} ticketRepositoryUrl={ticketRepositoryUrl} />
        ))}
        {!subtasks.length && <p className="px-5 py-8 text-center text-sm text-slate-500 sm:px-7">No subtasks yet.</p>}
      </div>

      {canWork && (
        <details className="border-t border-stone-100 bg-slate-50/60">
          <summary className="m-5 inline-flex h-10 cursor-pointer list-none items-center gap-2 rounded-md border border-input bg-surface px-4 text-sm font-medium shadow-sm hover:bg-stone-50 marker:hidden sm:mx-7"><Plus aria-hidden="true" className="size-4" />Add a subtask</summary>
          <form action={formAction} className="grid animate-fade-up gap-4 border-t border-stone-100 p-5 sm:p-7">
            <input name="projectId" type="hidden" value={projectId} /><input name="ticketId" type="hidden" value={ticketId} />
            <h3 className="text-sm font-semibold">Add a subtask</h3>
            <div className="space-y-2"><Label htmlFor="subtask-title">Title</Label><Input id="subtask-title" maxLength={200} minLength={2} name="title" placeholder="Implement responsive empty state" required /></div>
            <div className="space-y-2"><Label htmlFor="subtask-description">Description</Label><RichTextEditor id="subtask-description" maxLength={2000} minHeight="min-h-20" name="description" /></div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2"><Label htmlFor="subtask-assignee">Assignee</Label><select className="flex h-10 w-full rounded-md border border-input bg-surface px-3 text-sm shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring" defaultValue="" id="subtask-assignee" name="assigneeId"><option value="">Unassigned</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div>
              <div className="space-y-2"><Label htmlFor="subtask-due-date">Due date</Label><DatePicker id="subtask-due-date" name="dueDate" /></div>
              <div className="space-y-2"><Label htmlFor="subtask-estimate">Estimated hours</Label><Input id="subtask-estimate" min="0" name="estimatedHours" step="0.25" type="number" /></div>
              <div className="space-y-2"><Label htmlFor="subtask-logged">Logged hours</Label><Input id="subtask-logged" min="0" name="loggedHours" step="0.25" type="number" /></div>
            </div>
            <FormMessage error={state.error} success={state.success} />
            <Button className="justify-self-start" disabled={pending} type="submit" variant="outline">{pending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Plus aria-hidden="true" />}{pending ? "Adding…" : "Add subtask"}</Button>
          </form>
        </details>
      )}
    </section>
  );
}
