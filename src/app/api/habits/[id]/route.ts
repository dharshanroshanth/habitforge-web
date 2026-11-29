import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { deleteUserHabit } from '@/lib/habits';
import { getSessionFromCookies, handleApiError } from '@/lib/http';
import { parseHabitId } from '@/lib/validation';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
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
    const deleted = await deleteUserHabit(pool, session.userId, habitId);
    if (!deleted) {
      return NextResponse.json({ error: 'not_found', message: 'Habit not found.' }, { status: 404 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return handleApiError(err);
  }
}
