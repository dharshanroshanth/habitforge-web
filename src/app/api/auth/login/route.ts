import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { authenticateUser } from '@/lib/habits';
import { attachSessionCookie, handleApiError, isHttpsRequest, rejectCrossOrigin } from '@/lib/http';
import { enforceAuthRateLimit } from '@/lib/rate-limit';
import { LoginSchema } from '@/lib/validation';

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  const limited = enforceAuthRateLimit(req, 'login');
  if (limited) return limited;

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
