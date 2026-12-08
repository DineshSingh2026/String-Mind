/**
 * Server-side course catalogue for the public site: the launched courses and their real prices from the API
 * (GET /public/courses), merged with the static names and deliverables in courses.ts.
 *
 * - The course list and the course count follow the API. If the API is unreachable, the static list is shown without
 *   prices (`price: null` → "See the price in the app"), never a made-up number.
 * - The amount is shown as the API returns it. Course fees are paid in USDC or USDT on Solana, so the site always labels
 *   the amount "USDC/USDT" (owner decision while the payment rail is switched over); the API's currency label is not shown.
 */
import { serverGet } from '../hue/film/serverSeed';
import { STATIC_COURSES, type CourseView } from './courses';

interface PublicCourse {
  id: string;
  name: string;
  outputDescription?: string;
  available?: boolean;
  price?: { amount: string | number | null; currency?: string; assets?: string[]; free?: boolean; label?: string } | null;
}

export interface Catalogue {
  courses: CourseView[];
  /** true when the list and prices came from the API */
  live: boolean;
}

/** "Prompting Master" → "Prompting" (the API keeps the internal name). */
const displayName = (n: string) => n.replace(/\s+master$/i, '').trim();

function priceOf(p: PublicCourse['price']): CourseView['price'] {
  if (!p) return null;
  if (p.free) return { amount: '0', free: true };
  const n = Number(p.amount);
  if (p.amount == null || !Number.isFinite(n) || n < 0) return null;
  if (n === 0) return { amount: '0', free: true };
  return { amount: String(p.amount), free: false };
}

export async function getCatalogue(): Promise<Catalogue> {
  const res = await serverGet<{ items?: PublicCourse[] }>('/public/courses');
  const items = (res?.items ?? []).filter((c) => c && c.id && c.available !== false);
  if (!items.length) return { courses: STATIC_COURSES.map((c) => ({ ...c, price: null })), live: false };
  const known = new Map(STATIC_COURSES.map((c) => [c.id, c]));
  // static order first (the owner-approved order), then any course the API adds later
  const order = (id: string) => { const i = STATIC_COURSES.findIndex((c) => c.id === id); return i < 0 ? 999 : i; };
  const courses = [...items].sort((a, b) => order(a.id) - order(b.id)).map((c): CourseView => {
    const s = known.get(c.id);
    return {
      id: c.id,
      name: s?.name ?? displayName(c.name),
      deliverable: s?.deliverable ?? (c.outputDescription ? c.outputDescription.charAt(0).toUpperCase() + c.outputDescription.slice(1) : ''),
      price: priceOf(c.price),
    };
  });
  return { courses, live: true };
}

/** Lowest and highest paid price among the courses (null when no prices are known). */
export function priceRange(courses: CourseView[]): { min: string; max: string } | null {
  const paid = courses.map((c) => c.price).filter((p): p is { amount: string; free: boolean } => !!p && !p.free);
  if (!paid.length) return null;
  const sorted = [...paid].sort((a, b) => Number(a.amount) - Number(b.amount));
  return { min: sorted[0].amount, max: sorted[sorted.length - 1].amount };
}
