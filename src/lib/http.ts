import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  SESSION_COOKIE_NAME,
  type SessionPayload,
  signSessionToken,
  verifySessionToken,
} from './auth';
import { ConflictError, UnauthorizedError } from './habits';

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function isHttpsRequest(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0]?.trim() === 'https';
  return req.url.startsWith('https://');
}

export function attachSessionCookie(
  res: NextResponse,
  user: { id: number; email: string; name: string },
  secure = false,
): NextResponse {
  const token = signSessionToken(user);
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse, secure = false): NextResponse {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
  return res;
}

export function rejectCrossOrigin(req: Request): NextResponse | null {
  const origin = req.headers.get('origin');
  if (!origin) return null;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!host) return null;
  try {
    const originHost = new URL(origin).host;
    if (originHost !== host.split(',')[0]?.trim()) {
      return NextResponse.json(
        { error: 'forbidden', message: 'Cross-origin mutation rejected.' },
        { status: 403 },
      );
    }
    return null;
  } catch {
    return NextResponse.json({ error: 'forbidden', message: 'Invalid Origin header.' }, { status: 403 });
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof SyntaxError) {
    return NextResponse.json(
      { error: 'validation_error', message: 'Request body must be valid JSON.' },
      { status: 400 },
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: 'validation_error', message: err.issues.map((i) => i.message).join('; ') },
      { status: 400 },
    );
  }
  if (err instanceof ConflictError) {
    return NextResponse.json({ error: 'conflict', message: err.message }, { status: 409 });
  }
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: 'unauthorized', message: err.message }, { status: 401 });
  }
  console.error(err);
  return NextResponse.json(
    { error: 'internal_error', message: 'Unexpected server error.' },
    { status: 500 },
  );
}
