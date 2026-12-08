/**
 * Dev-only sanity check for the pure film timeline (apps/web has no test runner; no tooling added).
 * Run from apps/web:  npx tsx components/site/hue/film/__check.ts
 */
import { buildTimeline, chapters, marks } from './timeline';
import { EXAMPLE_MESSAGES, EXAMPLE_ROOM, EXAMPLE_ROOM_REFUNDED } from './example';
import { excerpt, keyLine, topic } from './extract';

function assert(cond: unknown, msg: string) { if (!cond) { console.error(`✗ ${msg}`); process.exitCode = 1; } else console.log(`✓ ${msg}`); }

const film = buildTimeline(EXAMPLE_ROOM, EXAMPLE_MESSAGES, { source: 'example' });
assert(film.duration === 40, 'compressed cut is 40 s');
assert(film.scenes.every((s, i, a) => i === 0 || s.start >= a[i - 1].start), 'scenes are ordered');
assert(chapters(film).length === 6, 'six chapters on the scrubber');
const m = marks(film);
assert(film.packets.every((p) => p.start >= m.coach && p.arrive <= m.practice), 'packets stay inside coaching');
assert(film.exercises.every((e) => e.start >= m.practice && e.end <= m.memory + 1e-9), 'exercises stay inside practice');
assert(film.pre === 31 && film.post === 36 && film.delta === 5, 'scores come from room.scores only');
assert(!/\d+\s*(IDLE|USDC)/.test(film.verdict.text), 'example verdict shows no USDC amount');
assert(buildTimeline(EXAMPLE_ROOM_REFUNDED, EXAMPLE_MESSAGES, { source: 'example' }).verdict.kind === 'refunded', 'refunded example variant');
const twice = JSON.stringify(buildTimeline(EXAMPLE_ROOM, EXAMPLE_MESSAGES, { source: 'example' }).packets);
assert(twice === JSON.stringify(film.packets), 'buildTimeline is deterministic');
const real = buildTimeline(EXAMPLE_ROOM, EXAMPLE_MESSAGES, { source: 'example', realTime: true });
assert(real.duration > 40 && real.duration <= 360 + 10, 'real-time cut follows timestamps (capped)');
assert(topic({ ...EXAMPLE_MESSAGES[4] }) === 'Read an A/B test honestly', 'topic() reads on "…"');
assert(keyLine('x\nDecision: Fix it first.\nWhy: y', ['Decision:']) === 'Fix it first.', 'keyLine() picks the Decision line');
assert(excerpt('One two three four five six. Second.', 20).endsWith('…'), 'excerpt() clips at a word boundary');
