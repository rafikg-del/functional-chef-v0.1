import { NextRequest, NextResponse } from 'next/server';
import { parseSynlabPDF, type SynlabExtraction } from '@/lib/synlab-pdf-parser';
import { patientAuthFailed } from '@/lib/patient/http';
import { requirePatientUser } from '@/lib/patient/require-patient';
import { createRateLimiter, rateLimitResponse } from '@/lib/security/rate-limit';
import { checkPdfUpload } from '@/lib/security/pdf-upload';
import type { BiomarkerMap } from '@/lib/patient/types';

const MANUAL_REQUIRED = {
  error: 'Impossible de lire ce PDF. Saisissez vos biomarqueurs manuellement.',
  manual_required: true as const,
};

const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

function extractionToBiomarkerMap(extraction: SynlabExtraction): BiomarkerMap {
  const map: BiomarkerMap = {};
  for (const bm of extraction.biomarkers) {
    if (bm.result === '' || bm.result === undefined) continue;
    map[bm.biomarker] = bm.result;
  }
  return map;
}

export async function POST(request: NextRequest) {
  const auth = await requirePatientUser();
  if (!auth.ok) return patientAuthFailed(auth);

  const limited = rateLimitResponse(limiter, request.headers);
  if (limited) return limited;

  let upload: Awaited<ReturnType<typeof checkPdfUpload>>;
  try {
    const form = await request.formData();
    upload = await checkPdfUpload(form.get('file'));
  } catch {
    return NextResponse.json(MANUAL_REQUIRED, { status: 422 });
  }

  if (!upload.ok) {
    // 400 (no file) keeps the manual-entry fallback; 413/415 are explicit rejections.
    return upload.status === 400
      ? NextResponse.json(MANUAL_REQUIRED, { status: 422 })
      : NextResponse.json({ ...MANUAL_REQUIRED, error: upload.error }, { status: upload.status });
  }

  try {
    const extraction = await parseSynlabPDF(upload.buffer);
    const biomarkers = extractionToBiomarkerMap(extraction);
    if (Object.keys(biomarkers).length === 0) {
      return NextResponse.json(MANUAL_REQUIRED, { status: 422 });
    }
    return NextResponse.json({ biomarkers });
  } catch {
    return NextResponse.json(MANUAL_REQUIRED, { status: 422 });
  }
}
