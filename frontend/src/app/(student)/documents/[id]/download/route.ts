import { downloadUrlResponseSchema } from '@wayfare/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';

/**
 * A plain link students can click: fetches a fresh 5-minute signed URL from the API
 * (which checks ownership and audits the download) and redirects to it.
 */
export async function GET(request: NextRequest, { params }: RouteContext<'/documents/[id]/download'>) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new NextResponse('Not found', { status: 404 });
  try {
    const { url } = await apiRequest(`/documents/${id.data}/download-url`, downloadUrlResponseSchema);
    return NextResponse.redirect(url, { status: 303, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return NextResponse.redirect(new URL('/sign-in', request.url), 303);
    }
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
      return new NextResponse('Not found', { status: 404 });
    }
    throw error;
  }
}
