import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { deleteUserHabit, updateUserHabit } from '@/lib/habits';
import { getSessionFromCookies, handleApiError, rejectCrossOrigin } from '@/lib/http';
import { UpdateHabitSchema, parseHabitId } from '@/lib/validation';

async function resolveAuthorizedHabit(
  context: { params: Promise<{ id: string }> },
): Promise<{ userId: number; habitId: number } | NextResponse> {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: 'unauthorized', message: 'Sign in required.' }, { status: 401 });
  }
  const { id: rawId } = await context.params;
  const habitId = parseHabitId(rawId);
  if (!habitId) {
    return NextResponse.json({ error: 'validation_error', message: 'Invalid habit ID.' }, { status: 400 });
  }
  return { userId: session.userId, habitId };
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  try {
    const auth = await resolveAuthorizedHabit(context);
    if (auth instanceof NextResponse) return auth;

    const body = UpdateHabitSchema.parse(await req.json());
    const pool = getPool();
    await ensureMigrated(pool);
    const habit = await updateUserHabit(pool, auth.userId, auth.habitId, body);
    if (!habit) {
      return NextResponse.json({ error: 'not_found', message: 'Habit not found.' }, { status: 404 });
    }
    return NextResponse.json({ habit });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;
  try {
    const auth = await resolveAuthorizedHabit(context);
    if (auth instanceof NextResponse) return auth;

    const pool = getPool();
    await ensureMigrated(pool);
    const deleted = await deleteUserHabit(pool, auth.userId, auth.habitId);
    if (!deleted) {
      return NextResponse.json({ error: 'not_found', message: 'Habit not found.' }, { status: 404 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return handleApiError(err);
  }
}
