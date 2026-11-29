import { NextResponse } from 'next/server';
import { checkDbHealth, getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ok = await checkDbHealth(getPool());
  if (!ok) {
    return NextResponse.json({ status: 'degraded', db: 'down' }, { status: 503 });
  }
  return NextResponse.json({ status: 'ok', db: 'up' });
}
