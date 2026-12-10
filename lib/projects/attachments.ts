import { createClient } from "@/lib/supabase/client";

export const ATTACHMENT_BUCKET = "ticket-attachments";
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export function attachmentProblem(file: File) {
  if (!ATTACHMENT_IMAGE_TYPES.includes(file.type)) return "Screenshots must be PNG, JPG, WebP or GIF images.";
  if (file.size > MAX_ATTACHMENT_BYTES) return `${file.name} is larger than 10 MB.`;
  return null;
}

/* Storage policies key off the first path segment, so it must stay the ticket id. */
export async function uploadTicketAttachments(ticketId: string, files: File[]) {
  const supabase = createClient();
  await Promise.all(files.map(async (file) => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80) || "screenshot.png";
    const path = `${ticketId}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadFailure } = await supabase.storage.from(ATTACHMENT_BUCKET).upload(path, file, { contentType: file.type });
    if (uploadFailure) throw uploadFailure;
    const { error: rowFailure } = await supabase.from("ticket_attachments").insert({ ticket_id: ticketId, storage_path: path, file_name: file.name.slice(0, 200), content_type: file.type, size_bytes: file.size });
    if (rowFailure) {
      await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]);
      throw rowFailure;
    }
  }));
}
