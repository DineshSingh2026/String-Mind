// stripFence: one reply = one submission; strip ONE outer code fence, otherwise keep the reply verbatim (it is scored as is).
import { describe, expect, it } from 'vitest';
import { stripFence } from '../src/modules/master-courses/lessons.js';

describe('stripFence', () => {
  it('strips a plain outer fence (with or without info string)', () => {
    expect(stripFence('```\nopenapi: 3.1.0\ninfo: {}\n```')).toBe('openapi: 3.1.0\ninfo: {}');
    expect(stripFence('```yaml\nopenapi: 3.1.0\n```\n')).toBe('openapi: 3.1.0');
    expect(stripFence('\n  ~~~html\n<p>x</p>\n~~~')).toBe('<p>x</p>');
    expect(stripFence('```\r\na\r\nb\r\n```')).toBe('a\nb');
  });

  it('strips an outer fence around Markdown that has its own balanced code blocks', () => {
    const md = '# Prompt\n\nUse this:\n\n```json\n{"a":1}\n```\n\nDone.';
    expect(stripFence('```\n' + md + '\n```')).toBe(md);
    expect(stripFence('````markdown\n' + md + '\n````')).toBe(md);
  });

  it('keeps the reply verbatim when it is not one fenced block', () => {
    const twoBlocks = '```js\na()\n```\nSome prose between.\n```js\nb()\n```';
    expect(stripFence(twoBlocks)).toBe(twoBlocks);
    const unfenced = '# Title\n\n```\ncode\n```';
    expect(stripFence(unfenced)).toBe(unfenced);
    const unclosed = '```\nno closing fence';
    expect(stripFence(unclosed)).toBe(unclosed);
    const trailing = '```\na\n```\nmore text';
    expect(stripFence(trailing)).toBe(trailing);
    expect(stripFence('plain text')).toBe('plain text');
  });
});
