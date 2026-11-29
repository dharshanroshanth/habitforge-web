import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { authenticateUser } from '@/lib/habits';
import { attachSessionCookie, handleApiError, isHttpsRequest } from '@/lib/http';
import { LoginSchema } from '@/lib/validation';

export async function POST(req: Request) {
  try {
    const body = LoginSchema.parse(await req.json());
    const pool = getPool();
    await ensureMigrated(pool);
    const user = await authenticateUser(pool, body);
    const res = NextResponse.json({ user }, { status: 200 });
    return attachSessionCookie(res, user, isHttpsRequest(req));
  } catch (err) {
    return handleApiError(err);
  }
}
