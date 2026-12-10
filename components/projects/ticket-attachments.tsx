"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ImagePlus, Loader2, Paperclip, Trash2 } from "lucide-react";
import { ATTACHMENT_BUCKET, ATTACHMENT_IMAGE_TYPES, attachmentProblem, uploadTicketAttachments } from "@/lib/projects/attachments";
import { createClient } from "@/lib/supabase/client";

export type TicketAttachmentView = { id: string; name: string; path: string; url: string | null; canDelete: boolean };

export function TicketAttachments({ ticketId, attachments }: { ticketId: string; attachments: TicketAttachmentView[] }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const working = busy || refreshing;

  async function upload(files: File[]) {
    setError(undefined);
    const problem = files.map(attachmentProblem).find(Boolean);
    if (problem) return setError(problem);
    if (!files.length) return;
    setBusy(true);
    try {
      await uploadTicketAttachments(ticketId, files.slice(0, 6));
      startRefresh(() => router.refresh());
    } catch {
      setError("Some screenshots could not be uploaded. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(attachment: TicketAttachmentView) {
    if (!window.confirm(`Remove ${attachment.name}?`)) return;
    setError(undefined);
    setBusy(true);
    const supabase = createClient();
    const { error: rowError } = await supabase.from("ticket_attachments").delete().eq("id", attachment.id);
    if (!rowError) await supabase.storage.from(ATTACHMENT_BUCKET).remove([attachment.path]);
    setBusy(false);
    if (rowError) return setError("That screenshot could not be removed.");
    startRefresh(() => router.refresh());
  }

  return (
    <section aria-labelledby="attachments-heading" className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold" id="attachments-heading"><Paperclip aria-hidden="true" className="size-4 text-slate-500" />Screenshots <span className="font-normal text-slate-500">{attachments.length}</span></h2>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 px-3 py-1.5 text-sm font-medium transition-colors hover:border-stone-400 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
          {working ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="size-4" />}
          {working ? "Saving…" : "Add images"}
          <input accept={ATTACHMENT_IMAGE_TYPES.join(",")} className="sr-only" disabled={working} multiple onChange={(event) => { void upload([...(event.target.files ?? [])]); event.target.value = ""; }} type="file" />
        </label>
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {attachments.length > 0 ? (
        <ul className="stagger mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {attachments.map((attachment) => (
            <li className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-stone-200 bg-stone-100" key={attachment.id}>
              {attachment.url ? (
                <a className="block size-full outline-none focus-visible:ring-2 focus-visible:ring-ring" href={attachment.url} rel="noreferrer" target="_blank">
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                  <img alt={attachment.name} className="size-full object-cover transition-transform duration-500 ease-out-expo group-hover:scale-105" loading="lazy" src={attachment.url} />
                  <span className="sr-only">Open {attachment.name} in a new tab</span>
                </a>
              ) : <span className="grid size-full place-items-center p-2 text-center text-xs text-slate-500">{attachment.name}</span>}
              {attachment.canDelete && (
                <button aria-label={`Remove ${attachment.name}`} className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-ink/80 text-white opacity-0 transition-opacity hover:bg-red-600 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100" disabled={working} onClick={() => void remove(attachment)} type="button"><Trash2 aria-hidden="true" className="size-3.5" /></button>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-sm text-slate-500">No screenshots yet. Images help the team see exactly what you mean.</p>}
    </section>
  );
}
