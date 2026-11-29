'use client';

import { useState } from 'react';
import type { HabitItem, UserSummary } from '@/lib/habits';

interface Props {
  initialUser: UserSummary | null;
  initialHabits: HabitItem[];
}

function CheckMarkIcon({ done }: { done: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect
        x="1.5"
        y="1.5"
        width="15"
        height="15"
        rx="3.5"
        stroke={done ? '#346538' : '#787774'}
        strokeWidth="1.5"
        fill={done ? '#EDF3EC' : '#FFFFFF'}
      />
      {done && (
        <path
          d="M5 9.2L7.7 11.8L13 6.5"
          stroke="#346538"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function HabitBoard({ initialUser, initialHabits }: Props) {
  const [user, setUser] = useState<UserSummary | null>(initialUser);
  const [habits, setHabits] = useState<HabitItem[]>(initialHabits);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('');
  const [cadence, setCadence] = useState<'daily' | 'weekdays'>('daily');
  const [targetMinutes, setTargetMinutes] = useState('25');
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCadence, setEditCadence] = useState<'daily' | 'weekdays'>('daily');
  const [editMinutes, setEditMinutes] = useState('20');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshHabits() {
    const r = await fetch('/api/habits', { cache: 'no-store' });
    if (r.ok) {
      const data = (await r.json()) as { habits: HabitItem[] };
      setHabits(data.habits);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        authMode === 'register' ? { email, name, password } : { email, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { user?: UserSummary; message?: string };
      if (!res.ok || !data.user) {
        setError(data.message ?? 'Authentication failed.');
        return;
      }
      setUser(data.user);
      setPassword('');
      await refreshHabits();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setHabits([]);
    setError(null);
  }

  async function handleCreateHabit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          cadence,
          targetMinutes: Number(targetMinutes) || 20,
        }),
      });
      const data = (await res.json()) as { habit?: HabitItem; message?: string };
      if (!res.ok || !data.habit) {
        setError(data.message ?? 'Could not create habit.');
        return;
      }
      setHabits((prev) => [data.habit!, ...prev]);
      setTitle('');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(habitId: number) {
    setError(null);
    const res = await fetch(`/api/habits/${habitId}/toggle`, { method: 'POST' });
    if (!res.ok) {
      const data = (await res.json()) as { message?: string };
      setError(data.message ?? 'Failed to update check-in.');
      return;
    }
    await refreshHabits();
  }

  async function handleDelete(habitId: number) {
    setError(null);
    const res = await fetch(`/api/habits/${habitId}`, { method: 'DELETE' });
    if (!res.ok) {
      setError('Failed to delete habit.');
      return;
    }
    if (editingId === habitId) setEditingId(null);
    setHabits((prev) => prev.filter((h) => h.id !== habitId));
  }

  function startEdit(habit: HabitItem) {
    setError(null);
    setEditingId(habit.id);
    setEditTitle(habit.title);
    setEditCadence(habit.cadence);
    setEditMinutes(String(habit.targetMinutes));
  }

  async function handleSaveEdit(e: React.FormEvent, habitId: number) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/habits/${habitId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle,
          cadence: editCadence,
          targetMinutes: Number(editMinutes) || 20,
        }),
      });
      const data = (await res.json()) as { habit?: HabitItem; message?: string };
      if (!res.ok || !data.habit) {
        setError(data.message ?? 'Could not update habit.');
        return;
      }
      setHabits((prev) => prev.map((h) => (h.id === habitId ? data.habit! : h)));
      setEditingId(null);
    } finally {
      setBusy(false);
    }
  }

  const completedCount = habits.filter((h) => h.completedToday).length;
  const completedMinutes = habits
    .filter((h) => h.completedToday)
    .reduce((sum, h) => sum + h.targetMinutes, 0);
  const totalMinutes = habits.reduce((sum, h) => sum + h.targetMinutes, 0);
  const bestStreak = habits.reduce((max, h) => Math.max(max, h.streakDays), 0);
  const visibleHabits = habits.filter((h) => {
    if (filter === 'pending') return !h.completedToday;
    if (filter === 'done') return h.completedToday;
    return true;
  });

  return (
    <main className="page-shell">
      <header className="topbar">
        <div>
          <h1 style={{ fontSize: '1.85rem' }}>HabitForge</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Quiet daily practice ledger
          </p>
        </div>
        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {user.name}
            </span>
            <button type="button" className="btn-secondary" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        ) : null}
      </header>

      {error ? (
        <div role="alert" className="alert-error">
          {error}
        </div>
      ) : null}

      {!user ? (
        <section className="card fade-enter" style={{ maxWidth: '440px', margin: '32px auto' }}>
          <h2 style={{ fontSize: '1.45rem', marginBottom: '6px' }}>
            {authMode === 'login' ? 'Sign in to your ledger' : 'Create your account'}
          </h2>
          <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            {authMode === 'login'
              ? 'Enter your credentials to view your daily habits.'
              : 'Your habits are private and stored in PostgreSQL.'}
          </p>

          <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: '12px' }}>
            {authMode === 'register' ? (
              <div>
                <label htmlFor="name" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Full name
                </label>
                <input
                  id="name"
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dharshan Roshanth"
                  required
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="email" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Email
              </label>
              <input
                id="email"
                type="email"
                className="input-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>

            <div>
              <label
                htmlFor="password"
                style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                className="input-field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
              />
            </div>

            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Working...' : authMode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <div style={{ marginTop: '16px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            {authMode === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '4px 10px', marginLeft: '6px' }}
                  onClick={() => {
                    setAuthMode('register');
                    setError(null);
                  }}
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '4px 10px', marginLeft: '6px' }}
                  onClick={() => {
                    setAuthMode('login');
                    setError(null);
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </section>
      ) : (
        <div className="fade-enter">
          <section className="bento-grid">
            <div className="card">
              <div className="stat-label">Active Habits</div>
              <div className="stat-value mono">{habits.length}</div>
            </div>
            <div className="card">
              <div className="stat-label">Completed Today</div>
              <div className="stat-value mono">
                {completedCount}/{habits.length}
              </div>
              <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                {completedMinutes}m / {totalMinutes}m logged
              </div>
            </div>
            <div className="card">
              <div className="stat-label">Longest Streak</div>
              <div className="stat-value mono">{bestStreak}d</div>
            </div>
          </section>

          <section className="card" style={{ marginBottom: '24px' }}>
            <h2 style={{ fontSize: '1.25rem', marginBottom: '14px' }}>Add daily practice</h2>
            <form
              onSubmit={handleCreateHabit}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 140px 110px auto',
                gap: '10px',
                alignItems: 'center',
              }}
            >
              <input
                aria-label="Habit title"
                className="input-field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Write backend integration tests"
                required
              />
              <select
                aria-label="Cadence"
                className="input-field"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as 'daily' | 'weekdays')}
              >
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
              </select>
              <input
                aria-label="Minutes"
                type="number"
                min={1}
                max={480}
                className="input-field mono"
                value={targetMinutes}
                onChange={(e) => setTargetMinutes(e.target.value)}
              />
              <button type="submit" className="btn-primary" disabled={busy}>
                Add habit
              </button>
            </form>
          </section>

          <section className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                marginBottom: '8px',
              }}
            >
              <h2 style={{ fontSize: '1.25rem', margin: 0 }}>Today&apos;s ledger</h2>
              <div style={{ display: 'flex', gap: '6px' }} role="group" aria-label="Filter habits">
                {(['all', 'pending', 'done'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={filter === tab ? 'btn-primary' : 'btn-secondary'}
                    style={{ padding: '5px 11px', fontSize: '0.8rem', textTransform: 'capitalize' }}
                    onClick={() => setFilter(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            {habits.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', margin: '12px 0 0' }}>
                No habits added yet. Create your first practice above.
              </p>
            ) : visibleHabits.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', margin: '12px 0 0' }}>
                No {filter} habits match this view.
              </p>
            ) : (
              <div>
                {visibleHabits.map((h) => (
                  <div key={h.id} className="habit-row">
                    {editingId === h.id ? (
                      <form
                        onSubmit={(e) => void handleSaveEdit(e, h.id)}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 130px 90px auto auto',
                          gap: '8px',
                          width: '100%',
                          alignItems: 'center',
                        }}
                      >
                        <input
                          aria-label="Edit habit title"
                          className="input-field"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          required
                        />
                        <select
                          aria-label="Edit cadence"
                          className="input-field"
                          value={editCadence}
                          onChange={(e) => setEditCadence(e.target.value as 'daily' | 'weekdays')}
                        >
                          <option value="daily">Daily</option>
                          <option value="weekdays">Weekdays</option>
                        </select>
                        <input
                          aria-label="Edit minutes"
                          type="number"
                          min={1}
                          max={480}
                          className="input-field mono"
                          value={editMinutes}
                          onChange={(e) => setEditMinutes(e.target.value)}
                        />
                        <button type="submit" className="btn-primary" disabled={busy}>
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <button
                            type="button"
                            aria-label={`Toggle ${h.title}`}
                            onClick={() => void handleToggle(h.id)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: 0,
                              cursor: 'pointer',
                              display: 'inline-flex',
                            }}
                          >
                            <CheckMarkIcon done={h.completedToday} />
                          </button>
                          <div>
                            <div style={{ fontWeight: 500 }}>{h.title}</div>
                            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                              <span className={`badge ${h.completedToday ? 'badge-done' : 'badge-pending'}`}>
                                {h.completedToday ? 'Done' : 'Pending'}
                              </span>
                              <span className="badge badge-cadence">{h.cadence}</span>
                              <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                                {h.targetMinutes}m · {h.streakDays}d streak
                              </span>
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            aria-label={`Edit ${h.title}`}
                            onClick={() => startEdit(h)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            aria-label={`Delete ${h.title}`}
                            onClick={() => void handleDelete(h.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
