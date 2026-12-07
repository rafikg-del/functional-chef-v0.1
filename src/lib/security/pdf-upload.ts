export const MAX_PDF_BYTES = 5 * 1024 * 1024;

export type PdfUploadCheck =
  | { ok: true; buffer: ArrayBuffer }
  | { ok: false; status: 400 | 413 | 415; error: string };

/** Validate an uploaded form entry: present File, <= 5 MB, PDF by declared type/name and magic bytes. */
export async function checkPdfUpload(
  raw: FormDataEntryValue | null | undefined
): Promise<PdfUploadCheck> {
  if (!(raw instanceof File)) return { ok: false, status: 400, error: 'Aucun fichier fourni.' };
  if (raw.size > MAX_PDF_BYTES) return { ok: false, status: 413, error: 'Fichier trop volumineux (5 Mo maximum).' };
  const declaredPdf = raw.type === 'application/pdf' || raw.name.toLowerCase().endsWith('.pdf');
  if (!declaredPdf) return { ok: false, status: 415, error: 'Seuls les fichiers PDF sont acceptés.' };

  const buffer = await raw.arrayBuffer();
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(5, buffer.byteLength)));
  if (magic !== '%PDF-') return { ok: false, status: 415, error: 'Seuls les fichiers PDF sont acceptés.' };
  return { ok: true, buffer };
}
