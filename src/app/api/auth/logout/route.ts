import { NextResponse } from 'next/server';
import { clearSessionCookie, isHttpsRequest, rejectCrossOrigin } from '@/lib/http';

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const res = NextResponse.json({ status: 'ok' });
  return clearSessionCookie(res, isHttpsRequest(req));
}
