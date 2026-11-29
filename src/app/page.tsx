import { HabitBoard } from '@/components/HabitBoard';
import { ensureMigrated, getPool } from '@/lib/db';
import { type HabitItem, listUserHabits } from '@/lib/habits';
import { getSessionFromCookies } from '@/lib/http';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getSessionFromCookies();
  let initialHabits: HabitItem[] = [];
  if (session) {
    const pool = getPool();
    await ensureMigrated(pool);
    initialHabits = await listUserHabits(pool, session.userId);
  }

  return (
    <HabitBoard
      initialUser={
        session ? { id: session.userId, email: session.email, name: session.name } : null
      }
      initialHabits={initialHabits}
    />
  );
}
