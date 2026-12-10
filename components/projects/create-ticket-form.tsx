"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ImagePlus, Loader2, Send, X } from "lucide-react";
import {
  createTicketAction,
  findSimilarTicketsAction,
  type ProjectActionState,
} from "@/app/projects/actions";
import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { ticketStatusLabel } from "@/lib/projects/labels";
import { CLIENT_PRIORITY_LABELS, TICKET_TYPE_DETAILS } from "@/lib/projects/ticket-meta";
import { TICKET_PRIORITIES, TICKET_TYPES, isTicketStatus, type TicketPriority, type TicketType } from "@/lib/projects/validation";
import { ATTACHMENT_IMAGE_TYPES, attachmentProblem, uploadTicketAttachments } from "@/lib/projects/attachments";
import { cn } from "@/lib/utils";

export type TicketMemberOption = { id: string; name: string };

type Screenshot = { id: string; file: File; preview: string };
type SimilarTicket = { id: string; title: string; status: string };

const initialState: ProjectActionState = {};
const MAX_SCREENSHOTS = 6;
const selectClass = "flex h-10 w-full rounded-md border border-input bg-surface px-3 text-sm shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

function Required() {
  return <span aria-hidden="true" className="text-brand">*</span>;
}

function SectionTitle({ step, title, hint }: { step: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white">{step}</span>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

export function CreateTicketForm({
  projectId,
  onCreated,
  clientRequest = false,
  canPlan = false,
  members = [],
}: {
  projectId: string;
  onCreated?: () => void;
  clientRequest?: boolean;
  canPlan?: boolean;
  members?: TicketMemberOption[];
}) {
  const [state, formAction, pending] = useActionState(createTicketAction, initialState);
  const [ticketType, setTicketType] = useState<TicketType>("bug");
  const [title, setTitle] = useState("");
  const [similar, setSimilar] = useState<SimilarTicket[]>([]);
  const [screenshots, setScreenshots] = useState<Screenshot[]>([]);
  const [uploadError, setUploadError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [neededBy, setNeededBy] = useState("");
  const [labelsText, setLabelsText] = useState("");
  const [filled, setFilled] = useState<Record<string, boolean>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const uploadedFor = useRef<string>(undefined);
  const screenshotsRef = useRef(screenshots);
  useEffect(() => { screenshotsRef.current = screenshots; }, [screenshots]);

  const isBug = ticketType === "bug";
  const needsPage = isBug || ticketType === "feature_update";

  useEffect(() => () => screenshotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview)), []);

  useEffect(() => {
    const query = title.trim();
    if (query.length < 4) return;
    const timer = window.setTimeout(() => {
      findSimilarTicketsAction(projectId, query).then(setSimilar).catch(() => setSimilar([]));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [projectId, title]);

  useEffect(() => {
    const ticketId = state.ticketId;
    if (!ticketId || uploadedFor.current === ticketId) return;
    uploadedFor.current = ticketId;
    const files = screenshotsRef.current;
    if (!files.length) {
      onCreated?.();
      return;
    }

    setUploading(true);
    uploadTicketAttachments(ticketId, files.map(({ file }) => file))
      .then(() => onCreated?.())
      .catch(() => setUploadError("The ticket was created, but some screenshots could not be uploaded. Add them from the ticket page."))
      .finally(() => setUploading(false));
  }, [state.ticketId, onCreated]);

  function addFiles(files: Iterable<File>) {
    setUploadError(undefined);
    const accepted: Screenshot[] = [];
    for (const file of files) {
      const problem = attachmentProblem(file);
      if (problem) { setUploadError(problem); continue; }
      accepted.push({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) });
    }
    setScreenshots((current) => {
      const next = [...current, ...accepted];
      next.slice(MAX_SCREENSHOTS).forEach((shot) => URL.revokeObjectURL(shot.preview));
      return next.slice(0, MAX_SCREENSHOTS);
    });
  }

  function removeScreenshot(id: string) {
    setScreenshots((current) => {
      const shot = current.find((item) => item.id === id);
      if (shot) URL.revokeObjectURL(shot.preview);
      return current.filter((item) => item.id !== id);
    });
  }

  function trackCompleteness() {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const has = (key: string) => String(data.get(key) ?? "").trim().length > 0;
    setFilled({
      title: has("title"),
      page: has("pageUrl"),
      main: isBug ? has("actualBehavior") : has("description"),
      detail: isBug ? has("reproductionSteps") || has("expectedBehavior") : has("acceptanceCriteria") || ticketType === "content_update",
      impact: has("businessImpact"),
    });
  }

  const checklist = useMemo(() => [
    { key: "title", label: "Clear title", required: true },
    ...(needsPage ? [{ key: "page", label: "Page URL", required: true }] : []),
    { key: "main", label: isBug ? "What is going wrong" : "What you need", required: true },
    { key: "detail", label: isBug ? "Steps or expected result" : "What success looks like", required: false },
    { key: "screenshots", label: "Screenshot", required: false },
    { key: "impact", label: "Business impact", required: false },
  ], [isBug, needsPage]);
  const status = { ...filled, screenshots: screenshots.length > 0 };
  const completed = checklist.filter((item) => status[item.key as keyof typeof status]).length;
  const percent = Math.round((completed / checklist.length) * 100);
  const missingRequired = checklist.filter((item) => item.required && !status[item.key as keyof typeof status]);
  const busy = pending || uploading;

  return (
    <form
      action={formAction}
      className="grid gap-7"
      onInput={trackCompleteness}
      onPaste={(event) => {
        const images = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
        if (images.length) { event.preventDefault(); addFiles(images); }
      }}
      ref={formRef}
    >
      <input name="projectId" type="hidden" value={projectId} />

      <fieldset className="grid gap-3">
        <legend className="sr-only">Request type</legend>
        <SectionTitle step={1} title={clientRequest ? "What kind of request is this?" : "Work type"} />
        <div className="grid gap-2 sm:grid-cols-2">
          {TICKET_TYPES.map((type) => {
            const detail = TICKET_TYPE_DETAILS[type];
            const Icon = detail.icon;
            return (
              <label className={cn("group relative flex cursor-pointer items-start gap-3 rounded-xl border bg-surface p-3.5 transition-[border-color,box-shadow,transform] duration-200 ease-out-expo hover:-translate-y-0.5 hover:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring motion-reduce:hover:translate-y-0", ticketType === type ? "border-ink shadow-sm" : "border-stone-200")} key={type}>
                <input checked={ticketType === type} className="sr-only" name="ticketType" onChange={() => { setTicketType(type); window.setTimeout(trackCompleteness); }} type="radio" value={type} />
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg transition-transform duration-300 group-hover:scale-105", detail.classes)}><Icon aria-hidden="true" className="size-4" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{clientRequest ? detail.clientLabel : detail.label}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500">{detail.hint}</span>
                </span>
                {ticketType === type && <CheckCircle2 aria-hidden="true" className="absolute right-3 top-3 size-4 animate-scale-in text-ink" />}
              </label>
            );
          })}
        </div>
      </fieldset>

      <section className="grid gap-4" aria-labelledby="ticket-essentials">
        <SectionTitle step={2} title="The essentials" hint={clientRequest ? "The more specific, the faster we can estimate." : undefined} />
        <h3 className="sr-only" id="ticket-essentials">The essentials</h3>
        <div className="space-y-2">
          <Label htmlFor="ticket-title">Title <Required /></Label>
          <Input autoComplete="off" id="ticket-title" maxLength={140} minLength={2} name="title" onChange={(event) => { setTitle(event.target.value); if (event.target.value.trim().length < 4) setSimilar([]); }} placeholder={isBug ? "Add to cart does nothing on mobile product pages" : ticketType === "content_update" ? "Update the holiday shipping banner" : "Add a size guide to product pages"} required />
          {similar.length > 0 && (
            <div className="animate-fade-in rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="status">
              <p className="font-semibold">Possibly already requested</p>
              <ul className="mt-1.5 grid gap-1">
                {similar.map((ticket) => (
                  <li key={ticket.id}>
                    <Link className="underline-offset-2 hover:underline" href={`/projects/${projectId}/tickets/${ticket.id}`} target="_blank">{ticket.title}</Link>
                    <span className="text-amber-800/80"> · {isTicketStatus(ticket.status) ? ticketStatusLabel(ticket.status, clientRequest) : ticket.status}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {needsPage || ticketType === "content_update" ? (
          <div className="space-y-2">
            <Label htmlFor="ticket-page-url">Page URL {needsPage ? <Required /> : <span className="font-normal text-slate-500">(optional)</span>}</Label>
            <Input id="ticket-page-url" inputMode="url" maxLength={2000} name="pageUrl" placeholder="https://yourstore.com/products/…" required={needsPage} type="url" />
          </div>
        ) : null}

        {isBug ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="ticket-actual">What is going wrong? <Required /></Label>
              <RichTextEditor id="ticket-actual" maxLength={3000} minHeight="min-h-24" name="actualBehavior" placeholder="Tapping Add to cart shows a spinner, then nothing is added." required />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ticket-expected">What should happen?</Label>
                <RichTextEditor id="ticket-expected" maxLength={3000} minHeight="min-h-20" name="expectedBehavior" placeholder="The item is added and the cart drawer opens." />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-reproduction">Steps to reproduce</Label>
                <RichTextEditor id="ticket-reproduction" maxLength={5000} minHeight="min-h-20" name="reproductionSteps" placeholder={"1. Open any product\n2. Pick a size\n3. Tap Add to cart"} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-end">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Where does it happen?</legend>
                <div className="flex flex-wrap gap-2">
                  {["desktop", "mobile", "tablet"].map((platform) => (
                    <label className="flex cursor-pointer items-center gap-2 rounded-full border border-stone-200 px-3 py-1.5 text-sm capitalize transition-colors has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring" key={platform}>
                      <input className="sr-only" name="affectedPlatforms" type="checkbox" value={platform} />{platform}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-2">
                <Label htmlFor="ticket-environment">Device and browser</Label>
                <Input id="ticket-environment" maxLength={300} name="environment" placeholder="iPhone 15, Safari" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="ticket-description">{ticketType === "content_update" ? "What should change?" : ticketType === "feature_update" ? "What should change, and why?" : "What do you need, and who is it for?"} <Required /></Label>
              <RichTextEditor
                id="ticket-description"
                maxLength={2000}
                minHeight="min-h-24"
                name="description"
                placeholder={ticketType === "content_update" ? "Replace the homepage banner copy with: …" : ticketType === "feature_update" ? "Today the filters reset on mobile. Shoppers should keep their selections when…" : "Shoppers keep asking about fit. A size guide on product pages would…"}
                required
              />
            </div>
            {ticketType !== "content_update" && (
              <div className="space-y-2">
                <Label htmlFor="ticket-acceptance">What does done look like?</Label>
                <RichTextEditor id="ticket-acceptance" maxLength={5000} minHeight="min-h-20" name="acceptanceCriteria" placeholder={"- A Size guide link appears under the size picker\n- It opens a popup on desktop and mobile"} />
              </div>
            )}
          </>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="ticket-screenshots">
        <SectionTitle step={3} title="Screenshots" hint="Drop, choose or paste images. Up to 6, 10 MB each." />
        <h3 className="sr-only" id="ticket-screenshots">Screenshots</h3>
        <label
          className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-200 bg-stone-50/60 px-4 py-6 text-center text-sm text-slate-600 transition-colors hover:border-stone-400 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring data-[drag=true]:border-brand data-[drag=true]:bg-brand/5"
          onDragLeave={(event) => event.currentTarget.removeAttribute("data-drag")}
          onDragOver={(event) => { event.preventDefault(); event.currentTarget.setAttribute("data-drag", "true"); }}
          onDrop={(event) => { event.preventDefault(); event.currentTarget.removeAttribute("data-drag"); addFiles(event.dataTransfer.files); }}
        >
          <ImagePlus aria-hidden="true" className="size-6 text-slate-500 transition-transform duration-300 group-hover:-translate-y-0.5" />
          <span><span className="font-semibold text-slate-950">Choose images</span> or drag them here</span>
          <input accept={ATTACHMENT_IMAGE_TYPES.join(",")} className="sr-only" multiple onChange={(event) => { addFiles(event.target.files ?? []); event.target.value = ""; }} type="file" />
        </label>
        {screenshots.length > 0 && (
          <ul className="stagger grid grid-cols-3 gap-2 sm:grid-cols-6">
            {screenshots.map((shot) => (
              <li className="group relative aspect-square animate-scale-in overflow-hidden rounded-lg border border-stone-200 bg-stone-100" key={shot.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                <img alt={shot.file.name} className="size-full object-cover" src={shot.preview} />
                <button aria-label={`Remove ${shot.file.name}`} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-ink/80 text-white opacity-90 transition-opacity hover:opacity-100 focus-visible:opacity-100" onClick={() => removeScreenshot(shot.id)} type="button"><X aria-hidden="true" className="size-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-4" aria-labelledby="ticket-timing">
        <SectionTitle step={4} title="Timing and impact" />
        <h3 className="sr-only" id="ticket-timing">Timing and impact</h3>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{clientRequest ? "How urgent is it?" : "Priority"}</legend>
          <div className="grid grid-cols-3 gap-2">
            {[...TICKET_PRIORITIES].reverse().map((value: TicketPriority) => (
              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-stone-200 px-3 py-2 text-sm font-medium transition-colors has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring" key={value}>
                <input className="sr-only" defaultChecked={value === "medium"} name="priority" type="radio" value={value} />
                {clientRequest ? CLIENT_PRIORITY_LABELS[value] : value[0].toUpperCase() + value.slice(1)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="ticket-impact">Business impact</Label>
          <Input id="ticket-impact" maxLength={2000} name="businessImpact" placeholder={isBug ? "All mobile shoppers on product pages; lost sales since Monday" : "Expected to reduce sizing returns"} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ticket-needed-by">Needed by</Label>
            <DatePicker id="ticket-needed-by" name="neededBy" onChange={(event) => setNeededBy(event.target.value)} />
          </div>
          {neededBy && (
            <div className="animate-fade-in space-y-2">
              <Label htmlFor="ticket-needed-by-reason">Why that date?</Label>
              <Input id="ticket-needed-by-reason" maxLength={300} name="neededByReason" placeholder="Black Friday campaign launch" />
            </div>
          )}
        </div>
        {clientRequest && <p className="text-xs text-slate-500">We confirm the estimate and target date after reviewing your request.</p>}
      </section>

      <details className="disclosure group rounded-xl border border-stone-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold">
          <span>{clientRequest ? "Helpful links" : canPlan ? "Planning, labels and links" : "Links and notes"}<span className="ml-2 font-normal text-slate-500">optional</span></span>
          <ChevronDown aria-hidden="true" className="size-4 text-slate-500 transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 border-t border-stone-100 p-4">
          {!clientRequest && canPlan && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="ticket-assignee">Assignee</Label>
                <select className={selectClass} defaultValue="" id="ticket-assignee" name="assigneeId">
                  <option value="">Auto-assign</option>
                  {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </div>
              <div className="space-y-2"><Label htmlFor="ticket-due-date">Due date</Label><DatePicker id="ticket-due-date" name="dueDate" /></div>
              <div className="space-y-2"><Label htmlFor="ticket-estimated-hours">Estimate (hours)</Label><Input id="ticket-estimated-hours" min="0" name="estimatedHours" placeholder="2.5" step="0.25" type="number" /></div>
            </div>
          )}
          {!clientRequest && (
            <div className="space-y-2">
              <Label htmlFor="ticket-labels">Labels</Label>
              <Input id="ticket-labels" onChange={(event) => setLabelsText(event.target.value)} placeholder="checkout, mobile" value={labelsText} />
              {labelsText.split(",").map((label) => label.trim()).filter(Boolean).map((label) => <input key={label} name="labels" type="hidden" value={label} />)}
              <p className="text-xs text-slate-500">Comma separated. Topic labels such as checkout or speed are added automatically.</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="ticket-reference-url">Reference or example</Label><Input id="ticket-reference-url" maxLength={2000} name="referenceUrl" placeholder="https://…" type="url" /></div>
            <div className="space-y-2"><Label htmlFor="ticket-design-url">Design file</Label><Input id="ticket-design-url" maxLength={2000} name="designUrl" placeholder="https://figma.com/…" type="url" /></div>
            {!clientRequest && <div className="space-y-2"><Label htmlFor="ticket-preview-url">Preview URL</Label><Input id="ticket-preview-url" maxLength={2000} name="previewUrl" placeholder="https://…" type="url" /></div>}
            {!clientRequest && <div className="space-y-2"><Label htmlFor="ticket-repository-url">Repository</Label><Input id="ticket-repository-url" maxLength={2000} name="repositoryUrl" placeholder="https://github.com/…" type="url" /></div>}
          </div>
          {!clientRequest && <div className="space-y-2"><Label htmlFor="ticket-dev-notes">Development notes</Label><RichTextEditor id="ticket-dev-notes" maxLength={10000} minHeight="min-h-20" name="devNotes" placeholder="Implementation notes, constraints, related tickets…" /></div>}
        </div>
      </details>

      <div className="sticky bottom-0 -mx-5 -mb-5 grid gap-3 border-t border-stone-100 bg-surface/95 px-5 py-4 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6">
        <div className="flex items-center gap-3">
          <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
            <div className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out-expo" style={{ width: `${percent}%` }} />
          </div>
          <p className="shrink-0 text-xs text-slate-500" aria-live="polite">
            {missingRequired.length ? `Still needed: ${missingRequired.map((item) => item.label.toLowerCase()).join(", ")}` : percent === 100 ? "Ready to send" : `${completed} of ${checklist.length} details added`}
          </p>
        </div>
        <FormMessage error={state.error ?? uploadError} success={uploading ? undefined : state.success} />
        <Button className="justify-self-end" disabled={busy} type="submit">
          {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
          {uploading ? "Uploading screenshots…" : pending ? "Sending…" : clientRequest ? "Submit request" : "Create ticket"}
        </Button>
      </div>
    </form>
  );
}
