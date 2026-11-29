import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/http';

export async function POST() {
  const res = NextResponse.json({ status: 'ok' });
  return clearSessionCookie(res);
}
