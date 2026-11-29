import { NextResponse } from 'next/server';
import { ensureMigrated, getPool } from '@/lib/db';
import { createUserHabit, listUserHabits } from '@/lib/habits';
import { getSessionFromCookies, handleApiError } from '@/lib/http';
import { CreateHabitSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: 'unauthorized', message: 'Sign in required.' }, { status: 401 });
    }
    const pool = getPool();
    await ensureMigrated(pool);
    const habits = await listUserHabits(pool, session.userId);
    return NextResponse.json({ habits });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: 'unauthorized', message: 'Sign in required.' }, { status: 401 });
    }
    const body = CreateHabitSchema.parse(await req.json());
    const pool = getPool();
    await ensureMigrated(pool);
    const habit = await createUserHabit(pool, session.userId, body);
    return NextResponse.json({ habit }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
