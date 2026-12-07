import { NextRequest, NextResponse } from 'next/server';
import { parseSynlabPDF, extractionToJSON } from '@/lib/synlab-pdf-parser';
import { createRateLimiter, rateLimitResponse } from '@/lib/security/rate-limit';
import { checkPdfUpload } from '@/lib/security/pdf-upload';
import { requireSessionActor } from '@/lib/security/actor';

const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

export async function POST(request: NextRequest) {
  const auth = await requireSessionActor();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!auth.professional) {
    return NextResponse.json({ error: 'Professional profile required' }, { status: 403 });
  }

  const limited = rateLimitResponse(limiter, request.headers);
  if (limited) return limited;

  try {
    const formData = await request.formData();
    const upload = await checkPdfUpload(formData.get('file'));
    if (!upload.ok) {
      return NextResponse.json({ error: upload.error }, { status: upload.status });
    }
    const extraction = await parseSynlabPDF(upload.buffer);
    const json = extractionToJSON(extraction);
    return NextResponse.json({
      success: true,
      data: json,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'PDF parsing failed' },
      { status: 500 }
    );
  }
}
