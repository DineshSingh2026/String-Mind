/**
 * Sandbox Agent — applying a procedure it HOLDS to the numbers in a task.
 *
 * The sandbox has no built-in domain knowledge. A procedure (solve a linear equation, take a residue modulo n, compute
 * simple interest) is only applied when a statement describing that procedure is among the agent's OWN retrieved
 * memory / knowledge items; the statement is cited in the answer. Without it the skill does not fire and the caller
 * abstains — so an agent that never learned the method does not get the number right, and one that learned it does.
 * Pure arithmetic written out in the task stays a built-in skill (sandbox.ts tryArithmetic).
 */
const formatNumber = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6));

interface Procedure {
  name: string;
  /** every pattern must match ONE held statement for the agent to know the method */
  knows: RegExp[];
  /** parse the task; null when the task is not this kind */
  parse: (task: string) => number[] | null;
  solve: (x: number[]) => number | null;
  show: (x: number[], v: number) => string;
}

const num = (s: string) => Number(s.replace(/[,\s]/g, ''));
const N = String.raw`\(?\s*(-?\d[\d,]*(?:\.\d+)?)\s*\)?`;

export const PROCEDURES: Procedure[] = [
  {
    name: 'linear equation',
    knows: [/\blinear equation/i, /\b(inverse operation|isolat|both sides)/i],
    parse: (t) => {
      const m = new RegExp(String.raw`solve for ([a-z])\s*[:.,]?\s*${N}\s*\*?\s*\1\s*([+-])\s*${N}\s*=\s*${N}`, 'i').exec(t);
      if (!m) return null;
      return [num(m[2]!), m[3] === '-' ? -num(m[4]!) : num(m[4]!), num(m[5]!)];
    },
    solve: ([a, b, c]) => (a ? (c! - b!) / a! : null),
    show: ([a, b, c], v) => `Isolate the variable by applying the same inverse operation to both sides: ${formatNumber(a!)}x = ${formatNumber(c!)} - (${formatNumber(b!)}) = ${formatNumber(c! - b!)}, so x = ${formatNumber(c! - b!)} / ${formatNumber(a!)} = ${formatNumber(v)}.`,
  },
  {
    name: 'residue modulo n',
    knows: [/\b(modulo|modular|remainder|residue|congruen)/i],
    parse: (t) => {
      const m = new RegExp(String.raw`(?:least non-?negative residue|remainder) of ${N} (?:modulo|mod|when divided by|divided by) ${N}`, 'i').exec(t);
      return m ? [num(m[1]!), num(m[2]!)] : null;
    },
    solve: ([a, n]) => (n && Number.isInteger(a) && Number.isInteger(n) ? ((a! % n!) + Math.abs(n!)) % Math.abs(n!) : null),
    show: ([a, n], v) => `${formatNumber(a!)} = ${formatNumber(Math.floor(a! / n!))} × ${formatNumber(n!)} + ${formatNumber(v)}, so the least nonnegative residue is ${formatNumber(v)}.`,
  },
  {
    name: 'simple interest',
    knows: [/\bsimple interest\b/i, /\b(principal|rate|time|years?)\b/i],
    parse: (t) => {
      const m = new RegExp(String.raw`principal of ${N}[^.]*?\b(\d+(?:\.\d+)?)\s*%\s*simple (?:annual )?interest for ${N} years?`, 'i').exec(t);
      return m ? [num(m[1]!), num(m[2]!), num(m[3]!)] : null;
    },
    solve: ([p, r, y]) => Math.round(p! * (r! / 100) * y! * 100) / 100,
    show: ([p, r, y], v) => `Simple interest = principal × rate × time = ${formatNumber(p!)} × ${formatNumber(r! / 100)} × ${formatNumber(y!)} = ${formatNumber(v)}.`,
  },
];

/** The held statement that teaches a procedure (null when the agent does not hold one). */
function heldMethod(p: Procedure, items: string[]): { index: number; text: string } | null {
  for (let i = 0; i < items.length; i++) {
    for (const s of items[i]!.split(/(?<=[.!?])\s+|\n+/)) if (p.knows.every((re) => re.test(s))) return { index: i, text: s.trim() };
  }
  return null;
}

/**
 * Apply a held procedure to the task. Returns the worked answer ending with "Final answer: <value>", or null when the
 * task is not one of these kinds or the agent does not hold the method.
 */
export function applyHeldProcedure(task: string, items: string[]): string | null {
  for (const p of PROCEDURES) {
    const x = p.parse(task);
    if (!x) continue;
    const method = heldMethod(p, items);
    if (!method) return null;
    const v = p.solve(x);
    if (v === null || !Number.isFinite(v)) return null;
    return `Using what I hold on ${p.name} [${method.index + 1}]: "${method.text.slice(0, 200)}"\n${p.show(x, v)}\nFinal answer: ${formatNumber(v)}`;
  }
  return null;
}
