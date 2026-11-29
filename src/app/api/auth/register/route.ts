import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { registerUser } from '@/lib/habits';
import { attachSessionCookie, handleApiError, isHttpsRequest } from '@/lib/http';
import { RegisterSchema } from '@/lib/validation';

export async function POST(req: Request) {
  try {
    const body = RegisterSchema.parse(await req.json());
    const pool = getPool();
    await ensureMigrated(pool);
    const user = await registerUser(pool, body);
    const res = NextResponse.json({ user }, { status: 201 });
    return attachSessionCookie(res, user, isHttpsRequest(req));
  } catch (err) {
    return handleApiError(err);
  }
}
