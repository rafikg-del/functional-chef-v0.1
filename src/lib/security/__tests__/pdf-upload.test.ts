import { describe, expect, it } from 'vitest';
import { checkPdfUpload, MAX_PDF_BYTES } from '../pdf-upload';

const file = (content: BlobPart, name: string, type: string) => new File([content], name, { type });

describe('checkPdfUpload', () => {
  it('rejects missing / non-File entries with 400', async () => {
    expect(await checkPdfUpload(null)).toMatchObject({ ok: false, status: 400 });
    expect(await checkPdfUpload('text')).toMatchObject({ ok: false, status: 400 });
  });
  it('rejects files over 5 MB with 413', async () => {
    const big = file(new Uint8Array(MAX_PDF_BYTES + 1), 'a.pdf', 'application/pdf');
    expect(await checkPdfUpload(big)).toMatchObject({ ok: false, status: 413 });
  });
  it('rejects non-PDF type/name and spoofed content with 415', async () => {
    expect(await checkPdfUpload(file('%PDF-1.4', 'a.txt', 'text/plain'))).toMatchObject({ status: 415 });
    expect(await checkPdfUpload(file('not a pdf', 'a.pdf', 'application/pdf'))).toMatchObject({ status: 415 });
  });
  it('accepts a real-looking PDF', async () => {
    expect(await checkPdfUpload(file('%PDF-1.4 ...', 'a.pdf', 'application/pdf'))).toMatchObject({ ok: true });
  });
});
