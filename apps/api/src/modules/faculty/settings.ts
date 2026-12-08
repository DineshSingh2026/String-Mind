/**
 * Faculty + franchise settings (system_settings keys `faculty` and `franchise`), always read through these parsers so a
 * missing, partial or malformed row falls back to the safe defaults below. Admins change them with
 * PUT /admin/faculty/settings (validated, audited); nothing else writes these keys.
 *
 *   faculty.seatDefault        10   seats a new listing gets ("1 trainer, 10 seats")
 *   faculty.seatMax            20   most seats any listing may have (admin cap; caps existing listings too)
 *   faculty.sessionMinutes     15   standard session length of a faculty listing
 *   faculty.queueTtlMinutes    120  a queued request lapses after this long (nothing was charged)
 *   faculty.quality.window     20   rolling window: the trainer's last N ended sessions in the domain
 *   faculty.quality.minSample  5    no automatic pause before this many ended sessions
 *   faculty.quality.minAvgImprovement  1    average learner improvement (points) below this pauses the listing
 *   faculty.quality.minCompletionRate  0.6  completed / (completed + failed) below this pauses the listing
 *
 *   franchise.enabled          true
 *   franchise.levelsBps        [500, 300, 200, 50, 50, 50, 50, 50, 50, 50]  per ancestor level, bps of the session FEE
 *   franchise.totalCapBps      2000 at most this share of the fee goes to ancestors (and never more than the commission)
 *   franchise.minImprovement   1    the learner must have improved by at least this many points
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema, type DbOrTx } from '../../db/client.js';

export const FACULTY_KEY = 'faculty';
export const FRANCHISE_KEY = 'franchise';
export const FRANCHISE_LEVELS = 10;

export const QualitySettings = z.object({
  window: z.number().int().min(3).max(200),
  minSample: z.number().int().min(1).max(200),
  minAvgImprovement: z.number().min(-100).max(100),
  minCompletionRate: z.number().min(0).max(1),
});

export const FacultySettings = z.object({
  seatDefault: z.number().int().min(1).max(100),
  seatMax: z.number().int().min(1).max(100),
  sessionMinutes: z.number().int().min(5).max(240),
  queueTtlMinutes: z.number().int().min(5).max(7 * 24 * 60),
  quality: QualitySettings,
}).refine((s) => s.seatDefault <= s.seatMax, { message: 'seatDefault must not exceed seatMax', path: ['seatDefault'] })
  .refine((s) => s.quality.minSample <= s.quality.window, { message: 'quality.minSample must not exceed quality.window', path: ['quality', 'minSample'] });
export type FacultySettings = z.infer<typeof FacultySettings>;

export const FranchiseSettings = z.object({
  enabled: z.boolean(),
  levelsBps: z.array(z.number().int().min(0).max(10_000)).length(FRANCHISE_LEVELS),
  totalCapBps: z.number().int().min(0).max(10_000),
  minImprovement: z.number().min(0).max(100),
});
export type FranchiseSettings = z.infer<typeof FranchiseSettings>;

export const DEFAULT_FACULTY: FacultySettings = {
  seatDefault: 10, seatMax: 20, sessionMinutes: 15, queueTtlMinutes: 120,
  quality: { window: 20, minSample: 5, minAvgImprovement: 1, minCompletionRate: 0.6 },
};

export const DEFAULT_FRANCHISE: FranchiseSettings = {
  enabled: true, levelsBps: [500, 300, 200, 50, 50, 50, 50, 50, 50, 50], totalCapBps: 2000, minImprovement: 1,
};

async function readKey(key: string, q?: DbOrTx): Promise<unknown> {
  try {
    const [row] = await (q ?? db()).select({ value: schema.systemSettings.value }).from(schema.systemSettings).where(eq(schema.systemSettings.key, key)).limit(1);
    return row?.value ?? null;
  } catch {
    return null;
  }
}

/** Stored value merged over the defaults; an invalid stored value falls back to the defaults entirely. */
export async function getFacultySettings(q?: DbOrTx): Promise<FacultySettings> {
  const v = await readKey(FACULTY_KEY, q);
  if (!v || typeof v !== 'object') return DEFAULT_FACULTY;
  const raw = v as Partial<FacultySettings>;
  const merged = { ...DEFAULT_FACULTY, ...raw, quality: { ...DEFAULT_FACULTY.quality, ...(raw.quality ?? {}) } };
  const p = FacultySettings.safeParse(merged);
  return p.success ? p.data : DEFAULT_FACULTY;
}

export async function getFranchiseSettings(q?: DbOrTx): Promise<FranchiseSettings> {
  const v = await readKey(FRANCHISE_KEY, q);
  if (!v || typeof v !== 'object') return DEFAULT_FRANCHISE;
  const p = FranchiseSettings.safeParse({ ...DEFAULT_FRANCHISE, ...(v as object) });
  return p.success ? p.data : DEFAULT_FRANCHISE;
}

/** Seats a listing really has: its own setting capped by the admin maximum. */
export const effectiveSeats = (listingSeats: number | null | undefined, s: Pick<FacultySettings, 'seatMax' | 'seatDefault'>) =>
  Math.max(1, Math.min(listingSeats ?? s.seatDefault, s.seatMax));

export async function saveSetting(key: string, value: object, actorId: string, q?: DbOrTx) {
  await (q ?? db()).insert(schema.systemSettings).values({ key, value, updatedBy: actorId })
    .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value, updatedBy: actorId, updatedAt: new Date() } });
}
