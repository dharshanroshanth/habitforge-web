import type { Pool } from 'pg';
import { hashPassword, verifyPassword } from './auth';

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export interface UserSummary {
  id: number;
  email: string;
  name: string;
}

export interface HabitItem {
  id: number;
  title: string;
  cadence: 'daily' | 'weekdays';
  targetMinutes: number;
  completedToday: boolean;
  streakDays: number;
  totalCompletions: number;
  createdAt: string;
}

export function computeStreak(completedDatesDesc: string[], todayIso: string): number {
  if (completedDatesDesc.length === 0) return 0;
  const set = new Set(completedDatesDesc);
  const start = new Date(`${todayIso}T00:00:00Z`);
  if (!set.has(todayIso)) {
    start.setUTCDate(start.getUTCDate() - 1);
    const yesterday = start.toISOString().slice(0, 10);
    if (!set.has(yesterday)) return 0;
  }
  let streak = 0;
  const cur = new Date(start);
  while (set.has(cur.toISOString().slice(0, 10))) {
    streak += 1;
    cur.setUTCDate(cur.getUTCDate() - 1);
  }
  return streak;
}

function todayUtcIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function registerUser(
  pool: Pool,
  input: { email: string; name: string; password: string },
): Promise<UserSummary> {
  const passwordHash = await hashPassword(input.password);
  try {
    const res = await pool.query<{ id: string; email: string; name: string }>(
      `INSERT INTO users (email, name, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, email, name`,
      [input.email, input.name, passwordHash],
    );
    const row = res.rows[0]!;
    return { id: Number(row.id), email: row.email, name: row.name };
  } catch (err) {
    if (typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505') {
      throw new ConflictError('An account with this email already exists.');
    }
    throw err;
  }
}

export async function authenticateUser(
  pool: Pool,
  input: { email: string; password: string },
): Promise<UserSummary> {
  const res = await pool.query<{ id: string; email: string; name: string; password_hash: string }>(
    'SELECT id, email, name, password_hash FROM users WHERE email = $1',
    [input.email],
  );
  const row = res.rows[0];
  if (!row || !(await verifyPassword(input.password, row.password_hash))) {
    throw new UnauthorizedError('Invalid email or password.');
  }
  return { id: Number(row.id), email: row.email, name: row.name };
}

export async function listUserHabits(
  pool: Pool,
  userId: number,
  todayIso = todayUtcIso(),
): Promise<HabitItem[]> {
  const habitsRes = await pool.query<{
    id: string;
    title: string;
    cadence: 'daily' | 'weekdays';
    target_minutes: number;
    created_at: Date;
  }>(
    `SELECT id, title, cadence, target_minutes, created_at
     FROM habits
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );

  if (habitsRes.rows.length === 0) return [];
  const habitIds = habitsRes.rows.map((h) => Number(h.id));

  const logsRes = await pool.query<{ habit_id: string; log_date: Date | string }>(
    `SELECT habit_id, log_date::text AS log_date
     FROM habit_logs
     WHERE habit_id = ANY($1::bigint[])
     ORDER BY log_date DESC`,
    [habitIds],
  );

  const logsByHabit = new Map<number, string[]>();
  for (const row of logsRes.rows) {
    const id = Number(row.habit_id);
    const list = logsByHabit.get(id) ?? [];
    list.push(String(row.log_date).slice(0, 10));
    logsByHabit.set(id, list);
  }

  return habitsRes.rows.map((h) => {
    const id = Number(h.id);
    const dates = logsByHabit.get(id) ?? [];
    return {
      id,
      title: h.title,
      cadence: h.cadence,
      targetMinutes: h.target_minutes,
      completedToday: dates.includes(todayIso),
      streakDays: computeStreak(dates, todayIso),
      totalCompletions: dates.length,
      createdAt: h.created_at.toISOString(),
    };
  });
}

export async function createUserHabit(
  pool: Pool,
  userId: number,
  input: { title: string; cadence: 'daily' | 'weekdays'; targetMinutes: number },
): Promise<HabitItem> {
  const res = await pool.query<{
    id: string;
    title: string;
    cadence: 'daily' | 'weekdays';
    target_minutes: number;
    created_at: Date;
  }>(
    `INSERT INTO habits (user_id, title, cadence, target_minutes)
     VALUES ($1, $2, $3, $4)
     RETURNING id, title, cadence, target_minutes, created_at`,
    [userId, input.title, input.cadence, input.targetMinutes],
  );
  const row = res.rows[0]!;
  return {
    id: Number(row.id),
    title: row.title,
    cadence: row.cadence,
    targetMinutes: row.target_minutes,
    completedToday: false,
    streakDays: 0,
    totalCompletions: 0,
    createdAt: row.created_at.toISOString(),
  };
}

export async function toggleHabitCompletion(
  pool: Pool,
  userId: number,
  habitId: number,
  todayIso = todayUtcIso(),
): Promise<{ completedToday: boolean } | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const owned = await client.query(
      'SELECT 1 FROM habits WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [habitId, userId],
    );
    if ((owned.rowCount ?? 0) === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    const del = await client.query(
      'DELETE FROM habit_logs WHERE habit_id = $1 AND log_date = $2',
      [habitId, todayIso],
    );
    let completedToday = false;
    if ((del.rowCount ?? 0) === 0) {
      await client.query(
        'INSERT INTO habit_logs (habit_id, log_date) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [habitId, todayIso],
      );
      completedToday = true;
    }
    await client.query('COMMIT');
    return { completedToday };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateUserHabit(
  pool: Pool,
  userId: number,
  habitId: number,
  input: { title?: string; cadence?: 'daily' | 'weekdays'; targetMinutes?: number },
  todayIso = todayUtcIso(),
): Promise<HabitItem | null> {
  const res = await pool.query<{
    id: string;
    title: string;
    cadence: 'daily' | 'weekdays';
    target_minutes: number;
    created_at: Date;
  }>(
    `UPDATE habits
     SET title = COALESCE($1, title),
         cadence = COALESCE($2, cadence),
         target_minutes = COALESCE($3, target_minutes)
     WHERE id = $4 AND user_id = $5
     RETURNING id, title, cadence, target_minutes, created_at`,
    [input.title ?? null, input.cadence ?? null, input.targetMinutes ?? null, habitId, userId],
  );
  const row = res.rows[0];
  if (!row) return null;

  const logsRes = await pool.query<{ log_date: Date | string }>(
    `SELECT log_date::text AS log_date
     FROM habit_logs
     WHERE habit_id = $1
     ORDER BY log_date DESC`,
    [habitId],
  );
  const dates = logsRes.rows.map((r) => String(r.log_date).slice(0, 10));

  return {
    id: Number(row.id),
    title: row.title,
    cadence: row.cadence,
    targetMinutes: row.target_minutes,
    completedToday: dates.includes(todayIso),
    streakDays: computeStreak(dates, todayIso),
    totalCompletions: dates.length,
    createdAt: row.created_at.toISOString(),
  };
}

export async function deleteUserHabit(pool: Pool, userId: number, habitId: number): Promise<boolean> {
  const res = await pool.query('DELETE FROM habits WHERE id = $1 AND user_id = $2', [
    habitId,
    userId,
  ]);
  return (res.rowCount ?? 0) > 0;
}
