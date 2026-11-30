import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { registerUser } from '@/lib/habits';
import { attachSessionCookie, handleApiError, isHttpsRequest, rejectCrossOrigin } from '@/lib/http';
import { enforceAuthRateLimit } from '@/lib/rate-limit';
import { RegisterSchema } from '@/lib/validation';

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const limited = enforceAuthRateLimit(req, 'register');
  if (limited) return limited;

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
