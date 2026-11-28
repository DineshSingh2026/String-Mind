// .site bundle handling: parse, unpack into a fresh temp directory, serve from 127.0.0.1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

export const MAX_BYTES = 120 * 1024;
const ALLOWED_EXT = new Set(['.html', '.css', '.js', '.xml', '.txt', '.svg', '.json', '.webmanifest']);
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.xml': 'application/xml', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

export function unsafe(p) {
  if (!/^[A-Za-z0-9_\-./]+$/.test(p) || p.startsWith('/') || p.split('/').some((s) => !s || s === '.' || s === '..' || s.endsWith('.'))) return 'unsafe path';
  if (p.split('/').some((s) => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))) return 'reserved device name';
  if (!ALLOWED_EXT.has(path.extname(p).toLowerCase())) return 'file type not allowed';
  return null;
}

export function parseBundle(text) {
  const files = new Map();
  const problems = [];
  let cur = null, stray = 0;
  const open = (line) => {
    const name = line.replace(/^=== PAGE: /, '').replace(/ ===\s*$/, '').trim();
    const why = unsafe(name) || ([...files.keys()].some((k) => k.toLowerCase() === name.toLowerCase()) ? 'duplicate path' : null);
    if (why) problems.push(`${why}: ${name.slice(0, 60)}`);
    return { name: why ? null : name, body: [] };
  };
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const opens = /^=== PAGE: .+ ===\s*$/.test(line);
    if (cur) {
      if (/^=== END PAGE ===\s*$/.test(line)) {
        if (cur.name !== null) files.set(cur.name, cur.body.join('\n') + '\n');
        cur = null;
      } else if (opens) { problems.push('block opened before END PAGE'); cur = open(line); }
      else cur.body.push(line);
    } else if (opens) cur = open(line);
    else if (line.trim()) stray++;
  }
  if (cur) problems.push('last block has no END PAGE marker');
  if (stray) problems.push(`${stray} non-blank line(s) outside PAGE blocks`);
  return { files, problems };
}

export function unpack(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-webdev-'));
  for (const [name, body] of files) {
    const dest = path.join(dir, ...name.split('/'));
    if (!path.resolve(dest).startsWith(path.resolve(dir) + path.sep)) continue;
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, body);
    } catch { files.delete(name); } // e.g. a path used both as a file and as a folder
  }
  return dir;
}

// Only names present in the bundle's own file map are ever read from disk.
export function serve(dir, files) {
  const server = http.createServer((req, res) => {
    let p = '';
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1); } catch { p = '(bad)'; }
    if (p === '') p = 'index.html';
    if (p === 'favicon.ico' && !files.has(p)) { res.writeHead(204); return res.end(); }
    if (req.method !== 'GET' || !files.has(p)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found'); }
    res.writeHead(200, { 'content-type': `${TYPES[path.extname(p).toLowerCase()] || 'text/plain'}; charset=utf-8`, 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(path.join(dir, ...p.split('/'))));
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}
