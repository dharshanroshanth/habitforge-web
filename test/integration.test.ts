import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPool, runMigrations } from '../src/lib/db.js';
import {
  ConflictError,
  UnauthorizedError,
  authenticateUser,
  createUserHabit,
  deleteUserHabit,
  listUserHabits,
  registerUser,
  toggleHabitCompletion,
  updateUserHabit,
} from '../src/lib/habits.js';

const DB_URL =
  process.env.DATABASE_URL ?? 'postgresql://habitforge:habitforge_dev@127.0.0.1:5432/habitforge';

describe('HabitForge PostgreSQL integration', () => {
  const pool = createPool(DB_URL);

  beforeAll(async () => {
    await runMigrations(pool);
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE habit_logs, habits, users RESTART IDENTITY CASCADE');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('registers, authenticates, blocks duplicate emails, and rejects bad passwords', async () => {
    const user = await registerUser(pool, {
      email: 'dev@example.com',
      name: 'Dev User',
      password: 'Password!234',
    });
    expect(user.id).toBeGreaterThan(0);

    await expect(
      registerUser(pool, {
        email: 'dev@example.com',
        name: 'Dup',
        password: 'Password!234',
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    const ok = await authenticateUser(pool, {
      email: 'dev@example.com',
      password: 'Password!234',
    });
    expect(ok.id).toBe(user.id);

    await expect(
      authenticateUser(pool, { email: 'dev@example.com', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('enforces strict cross-user isolation and toggles completion cleanly', async () => {
    const alice = await registerUser(pool, {
      email: 'alice@example.com',
      name: 'Alice',
      password: 'Password!234',
    });
    const bob = await registerUser(pool, {
      email: 'bob@example.com',
      name: 'Bob',
      password: 'Password!234',
    });

    const habit = await createUserHabit(pool, alice.id, {
      title: 'Read 10 pages',
      cadence: 'daily',
      targetMinutes: 15,
    });

    // Bob cannot see, update, toggle, or delete Alice's habit
    expect(await listUserHabits(pool, bob.id)).toEqual([]);
    expect(
      await updateUserHabit(pool, bob.id, habit.id, { title: 'Hacked title' }, '2026-11-29'),
    ).toBeNull();
    expect(await toggleHabitCompletion(pool, bob.id, habit.id, '2026-11-29')).toBeNull();
    expect(await deleteUserHabit(pool, bob.id, habit.id)).toBe(false);

    // Alice toggles ON -> streak 1, updates habit cleanly without losing streak, then OFF -> streak 0
    const on = await toggleHabitCompletion(pool, alice.id, habit.id, '2026-11-29');
    expect(on?.completedToday).toBe(true);
    const updated = await updateUserHabit(
      pool,
      alice.id,
      habit.id,
      { title: 'Read 20 pages', targetMinutes: 30 },
      '2026-11-29',
    );
    expect(updated?.title).toBe('Read 20 pages');
    expect(updated?.targetMinutes).toBe(30);
    expect(updated?.completedToday).toBe(true);
    expect(updated?.streakDays).toBe(1);
    let aliceList = await listUserHabits(pool, alice.id, '2026-11-29');
    expect(aliceList[0]?.completedToday).toBe(true);
    expect(aliceList[0]?.streakDays).toBe(1);

    const off = await toggleHabitCompletion(pool, alice.id, habit.id, '2026-11-29');
    expect(off?.completedToday).toBe(false);
    aliceList = await listUserHabits(pool, alice.id, '2026-11-29');
    expect(aliceList[0]?.completedToday).toBe(false);
    expect(aliceList[0]?.streakDays).toBe(0);

    expect(await deleteUserHabit(pool, alice.id, habit.id)).toBe(true);
    expect(await listUserHabits(pool, alice.id, '2026-11-29')).toEqual([]);
  });
});
