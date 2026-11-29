import { z } from 'zod';

export const RegisterSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(160).toLowerCase(),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const LoginSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(160).toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});

export const CreateHabitSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  cadence: z.enum(['daily', 'weekdays']).default('daily'),
  targetMinutes: z.coerce.number().int().min(1).max(480).default(20),
});

export const UpdateHabitSchema = z
  .object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120).optional(),
    cadence: z.enum(['daily', 'weekdays']).optional(),
    targetMinutes: z.coerce.number().int().min(1).max(480).optional(),
  })
  .refine(
    (v) => v.title !== undefined || v.cadence !== undefined || v.targetMinutes !== undefined,
    'Provide at least one field to update.',
  );

export function parseHabitId(raw: string): number | null {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
