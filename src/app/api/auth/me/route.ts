import { NextResponse } from 'next/server';
import { getSessionFromCookies } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: 'unauthorized', message: 'Not signed in.' }, { status: 401 });
  }
  return NextResponse.json({
    user: { id: session.userId, email: session.email, name: session.name },
  });
}
