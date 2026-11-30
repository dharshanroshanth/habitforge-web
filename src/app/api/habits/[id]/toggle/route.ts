import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { toggleHabitCompletion } from '@/lib/habits';
import { getSessionFromCookies, handleApiError, rejectCrossOrigin } from '@/lib/http';
import { parseHabitId } from '@/lib/validation';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: 'unauthorized', message: 'Sign in required.' }, { status: 401 });
    }
    const { id: rawId } = await context.params;
    const habitId = parseHabitId(rawId);
    if (!habitId) {
      return NextResponse.json({ error: 'validation_error', message: 'Invalid habit ID.' }, { status: 400 });
    }
    const pool = getPool();
    await ensureMigrated(pool);
    const toggled = await toggleHabitCompletion(pool, session.userId, habitId);
    if (!toggled) {
      return NextResponse.json({ error: 'not_found', message: 'Habit not found.' }, { status: 404 });
    }
    return NextResponse.json(toggled);
  } catch (err) {
    return handleApiError(err);
  }
}
