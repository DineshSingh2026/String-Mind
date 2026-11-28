export function slugify(text, maxLen = 50) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const stripped = text.normalize('NFKD').replace(/\p{M}/gu, '');
  const lower = stripped.toLowerCase();
  const dashed = lower.replace(/[^a-z0-9]+/g, '-');
  const trimmed = dashed.replace(/^-+|-+$/g, '');
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen).replace(/-+$/, '');
}

export function truncate(text, max, ellipsis = '…') {
  if (max < ellipsis.length) throw new RangeError('max too small');
  if (text.length <= max) return text;
  return text.slice(0, max - ellipsis.length).trimEnd() + ellipsis;
}

const SMALL_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to']);

export function titleCase(text) {
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

export function countWords(text) {
  const m = text.match(/[\p{L}\p{N}']+/gu);
  return m ? m.length : 0;
}
