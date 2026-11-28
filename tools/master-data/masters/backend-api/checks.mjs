// Deterministic checker for the Backend & API master. Offline, no model. Real tooling: Spectral (OpenAPI recommended
// ruleset) + Ajv 2020-12 (examples validated against their schemas) + structural checks on the parsed document.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { parse as parseYaml } from 'yaml';
import { Spectral, Document } from '@stoplight/spectral-core';
import ParsersMod from '@stoplight/spectral-parsers';
const Parsers = ParsersMod.Yaml ? ParsersMod : ParsersMod.default;
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import ruleset from './ruleset.mjs';

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

function ptr(doc, ref) {
  let cur = doc;
  for (const part of ref.slice(2).split('/')) {
    if (!isObj(cur) && !Array.isArray(cur)) return undefined;
    cur = cur[decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return cur;
}
function makeResolver(doc) {
  const r = (node) => {
    let n = 0;
    while (isObj(node) && typeof node.$ref === 'string' && node.$ref.startsWith('#/') && n++ < 25) node = ptr(doc, node.$ref);
    return node;
  };
  return r;
}
function* walkRefs(node) {
  if (Array.isArray(node)) for (const x of node) yield* walkRefs(x);
  else if (isObj(node)) {
    if (typeof node.$ref === 'string') yield node.$ref;
    for (const [k, v] of Object.entries(node)) if (k !== 'example' && k !== 'examples') yield* walkRefs(v);
  }
}

function load(doc) {
  const R = makeResolver(doc);
  const ops = [];
  for (const [path, item0] of Object.entries(doc.paths || {})) {
    const item = R(item0) || {};
    for (const m of METHODS) {
      if (!isObj(item[m])) continue;
      const op = item[m];
      const params = [...(item.parameters || []), ...(op.parameters || [])].map(R).filter(isObj);
      const responses = {};
      for (const [code, resp] of Object.entries(op.responses || {})) responses[code] = { raw: resp, res: R(resp) || {} };
      ops.push({ path, method: m, op, params, responses, segs: path.split('/').filter(Boolean) });
    }
  }
  return { R, ops };
}
const isParamSeg = (s) => /^\{.+\}$/.test(s);
const lastIsParam = (o) => isParamSeg(o.segs[o.segs.length - 1] || '');
const isErr = (c) => /^[45]\d\d$/.test(c) || c === 'default';
const is2xx = (c) => /^2\d\d$/.test(c);
const hdrKeys = (res, R) => Object.keys(res.headers || {}).map((h) => h.toLowerCase());
const jsonSchema = (res, R) => {
  const c = res.content || {};
  const k = Object.keys(c).find((x) => /json/i.test(x));
  return k ? R(c[k].schema) : undefined;
};
function flatProps(s, R, depth = 0) {
  s = R(s);
  const out = {};
  if (!isObj(s) || depth > 8) return out;
  Object.assign(out, s.properties || {});
  for (const k of ['allOf', 'oneOf', 'anyOf']) if (Array.isArray(s[k])) for (const x of s[k]) Object.assign(out, flatProps(x, R, depth + 1));
  return out;
}
const typeOf = (s) => (Array.isArray(s?.type) ? s.type.filter((t) => t !== 'null')[0] : s?.type);
function* allSchemaProps(doc, R) {
  const seen = new Set();
  function* rec(s, depth) {
    if (!isObj(s) || depth > 10 || seen.has(s)) return;
    seen.add(s);
    for (const [name, p] of Object.entries(s.properties || {})) { yield { name, p, parent: s }; yield* rec(p, depth + 1); }
    if (isObj(s.items)) yield* rec(s.items, depth + 1);
    for (const k of ['allOf', 'oneOf', 'anyOf']) if (Array.isArray(s[k])) for (const x of s[k]) yield* rec(x, depth + 1);
  }
  for (const s of Object.values(doc.components?.schemas || {})) yield* rec(s, 0);
}
const problemLike = (s, R) => { const p = flatProps(s, R); return ['type', 'title', 'status', 'detail'].every((k) => k in p); };

function listEndpoints(ops, R) {
  return ops.filter((o) => {
    if (o.method !== 'get' || lastIsParam(o)) return false;
    const ok = Object.entries(o.responses).find(([c]) => is2xx(c));
    if (!ok) return false;
    const s = jsonSchema(ok[1].res, R);
    if (!s) return false;
    if (typeOf(s) === 'array') return true;
    return Object.values(flatProps(s, R)).some((p) => typeOf(R(p)) === 'array');
  });
}
const qnames = (o) => o.params.filter((p) => p.in === 'query').map((p) => p.name);
const short = (arr, n = 6) => (arr.length ? arr.slice(0, n).join('; ') + (arr.length > n ? `; +${arr.length - n} more` : '') : 'none');
const ratio = (a, b) => (b ? a / b : 1);
const pct = (x) => `${Math.round(x * 100)}%`;
const label = (o) => `${o.method.toUpperCase()} ${o.path}`;

// ---------------------------------------------------------------- checks
const CHECKS = [];
const add = (id, group, lbl, fn) => CHECKS.push({ id, group, label: lbl, fn });

add('structure', 'taught', 'Valid OpenAPI 3.1 document: openapi 3.1.x, info, paths with >= 8 operations, components, every local $ref resolves', ({ doc, ops }) => {
  const bad = [];
  if (!/^3\.1\./.test(String(doc.openapi))) bad.push(`openapi=${doc.openapi}`);
  if (!doc.info?.title || !doc.info?.version) bad.push('info.title/version missing');
  if (ops.length < 8) bad.push(`only ${ops.length} operations`);
  if (!isObj(doc.components)) bad.push('no components');
  const dangling = [...new Set([...walkRefs(doc)].filter((r) => r.startsWith('#/') && ptr(doc, r) === undefined))];
  if (dangling.length) bad.push(`dangling refs: ${short(dangling, 3)}`);
  const ext = [...walkRefs(doc)].filter((r) => !r.startsWith('#/'));
  if (ext.length) bad.push(`external refs (document must be self-contained): ${short(ext, 2)}`);
  return { pass: !bad.length, detail: bad.length ? bad.join(' | ') : `${ops.length} operations, ${Object.keys(doc.paths).length} paths` };
});

add('spectral-errors', 'taught', 'Spectral (OpenAPI recommended ruleset): 0 errors', ({ spec }) => {
  const errs = spec.filter((r) => r.severity === 0);
  return { pass: !errs.length, detail: errs.length ? `${errs.length} errors: ${short(errs.map((r) => `${r.code} @ ${r.path.join('/')}`), 4)}` : '0 errors' };
});

add('naming', 'taught', 'Resource naming: lowercase kebab-case plural nouns, no verbs in paths, camelCase named path parameters', ({ doc, ops }) => {
  const VERB = /^(get|create|delete|update|list|add|remove|fetch|set|edit|find|make|save|retrieve)(-|$)/;
  const bad = [];
  for (const path of Object.keys(doc.paths)) {
    const segs = path.split('/').filter(Boolean);
    segs.forEach((s, i) => {
      if (isParamSeg(s)) {
        const n = s.slice(1, -1);
        if (!/^[a-z][a-zA-Z0-9]*$/.test(n) || n.toLowerCase() === 'id') bad.push(`${path}: param ${s}`);
        return;
      }
      if (/^v\d+$/.test(s) || s === 'api') return;
      if (!/^[a-z][a-z0-9-]*$/.test(s)) bad.push(`${path}: segment "${s}" not lowercase kebab-case`);
      else if (VERB.test(s)) bad.push(`${path}: verb-like segment "${s}"`);
      if (isParamSeg(segs[i + 1] || '') && !/s$/.test(s) && !/^(people|children|data|staff|media)$/.test(s)) bad.push(`${path}: collection "${s}" not plural`);
    });
    if (path.length > 1 && path.endsWith('/')) bad.push(`${path}: trailing slash`);
  }
  return { pass: !bad.length, detail: bad.length ? short(bad) : `${Object.keys(doc.paths).length} paths clean` };
});

add('methods-status', 'taught', 'HTTP semantics: POST create -> 201/202, DELETE -> 204/202, no bodies on GET/DELETE, no creation or deletion answered with bare 200, item routes document 404', ({ ops }) => {
  const bad = [];
  for (const o of ops) {
    const codes = Object.keys(o.responses);
    const ok = codes.filter(is2xx);
    if (!ok.length) bad.push(`${label(o)}: no 2xx`);
    const lastSeg = o.segs[o.segs.length - 1] || '';
    const collectionPost = o.method === 'post' && !lastIsParam(o) && /s$/.test(lastSeg) && !/search$/.test(lastSeg);
    if (collectionPost && !ok.some((c) => c === '201' || c === '202')) bad.push(`${label(o)}: create should return 201/202 (has ${ok.join(',')})`);
    if (o.method === 'delete' && !ok.some((c) => c === '204' || c === '202')) bad.push(`${label(o)}: delete should return 204/202`);
    if (o.method === 'delete' && ok.includes('204') && o.responses['204'].res.content) bad.push(`${label(o)}: 204 with content`);
    if ((o.method === 'get' || o.method === 'delete') && o.op.requestBody) bad.push(`${label(o)}: ${o.method} has requestBody`);
    if (['put', 'patch'].includes(o.method) && !o.op.requestBody) bad.push(`${label(o)}: no requestBody`);
    if (o.method === 'get' && ok.length && !ok.includes('200') && !ok.includes('206')) bad.push(`${label(o)}: GET without 200`);
    if (lastIsParam(o) && ['get', 'put', 'patch', 'delete'].includes(o.method) && !codes.includes('404')) bad.push(`${label(o)}: no 404`);
  }
  return { pass: !bad.length, detail: bad.length ? short(bad) : `${ops.length} operations conform` };
});

add('location', 'taught', 'Every 201 creation response carries a Location header', ({ ops, R }) => {
  const c = ops.filter((o) => o.responses['201']);
  const bad = c.filter((o) => !hdrKeys(o.responses['201'].res, R).includes('location')).map(label);
  return { pass: c.length > 0 && !bad.length, detail: c.length ? (bad.length ? `missing on: ${short(bad)}` : `${c.length} creations ok`) : 'no 201 responses at all' };
});

add('problem-details', 'taught', 'Standard error model: every error response is application/problem+json with a RFC 9457-shaped schema (type, title, status, detail)', ({ ops, R }) => {
  let n = 0; const bad = [];
  for (const o of ops) for (const [c, r] of Object.entries(o.responses)) {
    if (!isErr(c)) continue; n++;
    const mt = r.res.content?.['application/problem+json'];
    if (!mt) { bad.push(`${label(o)} ${c}: not problem+json`); continue; }
    if (!problemLike(mt.schema, R)) bad.push(`${label(o)} ${c}: schema lacks type/title/status/detail`);
  }
  return { pass: n > 0 && !bad.length, detail: n ? (bad.length ? `${bad.length}/${n} bad: ${short(bad, 3)}` : `${n} error responses ok`) : 'no error responses' };
});

add('error-coverage', 'taught', 'Each operation documents >= 3 error outcomes; secured ops 401; ops with input 400/422', ({ doc, ops }) => {
  const bad = [];
  for (const o of ops) {
    const errs = Object.keys(o.responses).filter(isErr);
    if (errs.length < 3) bad.push(`${label(o)}: only ${errs.length} error responses`);
    const sec = o.op.security !== undefined ? o.op.security : doc.security;
    if (sec && sec.length && !errs.includes('401')) bad.push(`${label(o)}: secured but no 401`);
    if ((o.op.requestBody || qnames(o).length) && !errs.includes('400') && !errs.includes('422')) bad.push(`${label(o)}: takes input but no 400/422`);
  }
  return { pass: !bad.length, detail: bad.length ? short(bad) : 'all operations covered' };
});

add('pagination', 'taught', 'Every list endpoint is paginated: limit + cursor/offset parameters, object wrapper with items array and next-page/total member', ({ ops, R }) => {
  const lists = listEndpoints(ops, R);
  const bad = [];
  for (const o of lists) {
    const q = qnames(o).map((x) => x.toLowerCase());
    if (!q.some((x) => /^(limit|pagesize|page_size|per_page|perpage|first|top|max_?results|size)$/.test(x))) bad.push(`${label(o)}: no limit param`);
    if (!q.some((x) => /(cursor|token|after|before|offset|^page$|skip|starting_?after)/.test(x))) bad.push(`${label(o)}: no cursor/offset param`);
    const ok = Object.entries(o.responses).find(([c]) => is2xx(c));
    const s = jsonSchema(ok[1].res, R);
    if (typeOf(s) === 'array') { bad.push(`${label(o)}: bare array response`); continue; }
    const props = flatProps(s, R);
    if (!Object.keys(props).some((k) => /(next|cursor|token|hasmore|has_more|total|links|page)/i.test(k) && typeOf(R(props[k])) !== 'array')) bad.push(`${label(o)}: response has no next/total member`);
  }
  return { pass: lists.length > 0 && !bad.length, detail: lists.length ? (bad.length ? short(bad) : `${lists.length} list endpoints paginated`) : 'no list endpoints found' };
});

add('idempotency', 'taught', 'Every POST (except search) accepts an Idempotency-Key header', ({ ops }) => {
  const posts = ops.filter((o) => o.method === 'post' && !/search/.test(o.path));
  const bad = posts.filter((o) => !o.params.some((p) => p.in === 'header' && /^idempotency-key$/i.test(p.name))).map(label);
  return { pass: posts.length > 0 && !bad.length, detail: posts.length ? (bad.length ? `missing on: ${short(bad)}` : `${posts.length} POSTs ok`) : 'no POST operations' };
});

add('versioning', 'taught', 'Versioning strategy: major version in server URL / path prefix (or version header) and semantic info.version', ({ doc, ops }) => {
  const inUrl = (doc.servers || []).some((s) => /\/v\d+/.test(s.url || '')) || Object.keys(doc.paths).every((p) => /^\/v\d+\//.test(p));
  const inHdr = ops.some((o) => o.params.some((p) => p.in === 'header' && /version/i.test(p.name)));
  const semver = /^\d+\.\d+(\.\d+)?([-+].+)?$/.test(String(doc.info?.version || ''));
  return { pass: (inUrl || inHdr) && semver, detail: `version in url=${inUrl}, header=${inHdr}, info.version="${doc.info?.version}" semver=${semver}` };
});

add('security', 'taught', 'Security: valid securitySchemes defined, applied globally or on every operation, no credentials in query strings', ({ doc, ops }) => {
  const ss = doc.components?.securitySchemes || {};
  const bad = [];
  if (!Object.keys(ss).length) bad.push('no securitySchemes');
  for (const [n, s] of Object.entries(ss)) {
    if (!['http', 'apiKey', 'oauth2', 'openIdConnect', 'mutualTLS'].includes(s.type)) bad.push(`${n}: bad type`);
    if (s.type === 'apiKey' && s.in === 'query') bad.push(`${n}: apiKey in query`);
  }
  const used = [...(doc.security || []), ...ops.flatMap((o) => o.op.security || [])].flatMap((r) => Object.keys(r));
  for (const u of used) if (!ss[u]) bad.push(`security requirement "${u}" undefined`);
  const uncovered = ops.filter((o) => !(doc.security?.length) && !(o.op.security !== undefined)).map(label);
  if (uncovered.length) bad.push(`no security on: ${short(uncovered, 3)}`);
  if (!used.length) bad.push('no security requirements applied');
  return { pass: !bad.length, detail: bad.length ? bad.join(' | ') : `${Object.keys(ss).join(', ')} applied` };
});

add('rate-limit-429', 'taught', 'Every operation documents a 429 response with a Retry-After header', ({ ops, R }) => {
  const bad = ops.filter((o) => !o.responses['429'] || !hdrKeys(o.responses['429'].res, R).includes('retry-after')).map(label);
  return { pass: !bad.length, detail: bad.length ? `missing/incomplete on ${bad.length}: ${short(bad, 4)}` : 'all operations ok' };
});

// Examples ------------------------------------------------------------
function exampleStats({ doc, ops, R }) {
  const ajv = new Ajv2020({ strict: false, allErrors: false, allowUnionTypes: true });
  addFormats(ajv);
  const cache = new Map();
  const validate = (schema, value) => {
    const key = JSON.stringify(schema);
    let v = cache.get(key);
    if (!v) {
      try { v = ajv.compile({ ...(isObj(schema) ? schema : {}), components: doc.components }); } catch (e) { v = { err: e.message }; }
      cache.set(key, v);
    }
    if (v.err) return `schema not compilable: ${v.err.slice(0, 80)}`;
    return v(value) ? null : `${ajv.errorsText(v.errors, { dataVar: 'ex' }).slice(0, 110)}`;
  };
  const mts = []; // media types of request bodies and 2xx responses
  const seenMt = new Set();
  const addMt = (where, mt) => { if (isObj(mt) && !seenMt.has(mt)) { seenMt.add(mt); mts.push({ where, mt }); } };
  const all = []; // all examples anywhere
  for (const o of ops) {
    const rb = R(o.op.requestBody);
    for (const mt of Object.values(rb?.content || {})) addMt(`${label(o)} request`, mt);
    for (const [c, r] of Object.entries(o.responses)) if (is2xx(c)) for (const mt of Object.values(r.res.content || {})) addMt(`${label(o)} ${c}`, mt);
  }
  const collect = (where, mt) => {
    if ('example' in mt) all.push({ where, schema: mt.schema, value: mt.example });
    for (const [k, e] of Object.entries(mt.examples || {})) { const ev = R(e); if (isObj(ev) && 'value' in ev) all.push({ where: `${where} examples.${k}`, schema: mt.schema, value: ev.value }); }
  };
  const seenAll = new Set();
  const visitContent = (where, content) => { for (const mt of Object.values(content || {})) if (isObj(mt) && !seenAll.has(mt)) { seenAll.add(mt); collect(where, mt); } };
  for (const o of ops) {
    visitContent(`${label(o)} request`, R(o.op.requestBody)?.content);
    for (const [c, r] of Object.entries(o.responses)) visitContent(`${label(o)} ${c}`, r.res.content);
  }
  for (const [n, s] of Object.entries(doc.components?.schemas || {})) if (Array.isArray(s.examples)) s.examples.forEach((v, i) => all.push({ where: `schema ${n} examples[${i}]`, schema: { $ref: `#/components/schemas/${n}` }, value: v }));
  const withEx = mts.filter(({ mt }) => 'example' in mt || (isObj(mt.examples) && Object.keys(mt.examples).length) || (isObj(R(mt.schema)) && (R(mt.schema).example !== undefined || R(mt.schema).examples)));
  const invalid = [];
  for (const e of all) { const err = validate(e.schema, e.value); if (err) invalid.push(`${e.where}: ${err}`); }
  return { total: mts.length, withEx: withEx.length, exCount: all.length, invalid };
}
add('examples-valid', 'taught', 'Examples: >= 90% of request/2xx media types carry an example, and every example validates against its schema (Ajv 2020-12)', (ctx) => {
  const s = exampleStats(ctx);
  const cov = ratio(s.withEx, s.total);
  return { pass: cov >= 0.9 && !s.invalid.length && s.exCount > 0, detail: `coverage ${s.withEx}/${s.total} (${pct(cov)}), ${s.exCount} examples checked, ${s.invalid.length} invalid${s.invalid.length ? ': ' + short(s.invalid, 3) : ''}` };
});

add('operation-ids', 'taught', 'operationIds present on every operation, unique, camelCase verbNoun', ({ ops }) => {
  const ids = ops.map((o) => o.op.operationId);
  const bad = [];
  const seen = new Set();
  ops.forEach((o, i) => {
    const id = ids[i];
    if (!id) bad.push(`${label(o)}: missing`);
    else { if (seen.has(id)) bad.push(`${id}: duplicate`); seen.add(id); if (!/^[a-z][a-zA-Z0-9]*$/.test(id)) bad.push(`${id}: not camelCase`); }
  });
  return { pass: !bad.length, detail: bad.length ? short(bad) : `${ids.length} unique camelCase ids` };
});

add('descriptions', 'taught', 'Documentation: every operation has summary + description (>= 20 chars) and a tag; every parameter described; >= 90% of schema properties described', ({ doc, ops, R }) => {
  const bad = [];
  for (const o of ops) {
    if (!o.op.summary) bad.push(`${label(o)}: no summary`);
    if (!o.op.description || o.op.description.trim().length < 20) bad.push(`${label(o)}: description missing/short`);
    if (!o.op.tags?.length) bad.push(`${label(o)}: no tag`);
    for (const p of o.params) if (!p.description) bad.push(`${label(o)}: param ${p.name} undescribed`);
  }
  let np = 0, nd = 0;
  for (const { p } of allSchemaProps(doc, R)) { np++; if (p.description || p.$ref) nd++; }
  const r = ratio(nd, np);
  if (r < 0.9) bad.push(`property descriptions ${nd}/${np} (${pct(r)})`);
  if (!doc.info?.description || !doc.info?.contact || !doc.info?.license) bad.push('info needs description, contact, license');
  return { pass: !bad.length, detail: bad.length ? short(bad) : `all described, properties ${nd}/${np}` };
});

add('ref-reuse', 'taught', 'Reuse: >= 95% of error responses are $refs to components, and <= 10% of request/response bodies use inline object schemas', ({ ops, R }) => {
  let ne = 0, re = 0, nb = 0, inl = 0;
  for (const o of ops) {
    for (const [c, r] of Object.entries(o.responses)) {
      if (isErr(c)) { ne++; if (isObj(r.raw) && r.raw.$ref) re++; }
      if (is2xx(c)) for (const mt of Object.values(r.res.content || {})) { nb++; if (isObj(mt.schema) && !mt.schema.$ref && (mt.schema.properties || mt.schema.items?.properties)) inl++; }
    }
    for (const mt of Object.values(R(o.op.requestBody)?.content || {})) { nb++; if (isObj(mt.schema) && !mt.schema.$ref && mt.schema.properties) inl++; }
  }
  const a = ratio(re, ne), b = ratio(inl, nb);
  return { pass: ne > 0 && a >= 0.95 && b <= 0.1, detail: `error responses by $ref ${re}/${ne} (${pct(a)}); inline object bodies ${inl}/${nb} (${pct(b)})` };
});

// ---------------- held-out (not spelled out in the playbook) -----------
add('etag-if-match', 'held-out', 'Optimistic concurrency: item GET returns ETag; every PUT/PATCH takes If-Match and documents 412 (or 409/428)', ({ ops, R }) => {
  const writes = ops.filter((o) => ['put', 'patch'].includes(o.method));
  const bad = [];
  if (!writes.length) bad.push('no PUT/PATCH operations');
  for (const o of writes) {
    if (!o.params.some((p) => p.in === 'header' && /^if-match$/i.test(p.name))) bad.push(`${label(o)}: no If-Match`);
    if (!['412', '409', '428'].some((c) => o.responses[c])) bad.push(`${label(o)}: no 412/409/428`);
  }
  const gets = ops.filter((o) => o.method === 'get' && lastIsParam(o));
  if (!gets.some((o) => Object.entries(o.responses).some(([c, r]) => is2xx(c) && hdrKeys(r.res, R).includes('etag')))) bad.push('no item GET returns ETag');
  return { pass: !bad.length, detail: bad.length ? short(bad) : `${writes.length} writes guarded` };
});

add('filter-sort', 'held-out', 'Collections support filtering and sorting parameters (beyond paging) on every list endpoint', ({ ops, R }) => {
  const lists = listEndpoints(ops, R);
  const PAGE = /^(limit|pagesize|page_size|per_page|perpage|first|top|size|cursor|pagetoken|page_token|after|before|offset|page|skip|starting_?after|next_?token)$/i;
  const bad = [];
  for (const o of lists) {
    const q = qnames(o);
    if (!q.some((x) => /^(sort|order|orderby|order_by|sortby|sort_by)$/i.test(x))) bad.push(`${label(o)}: no sort/order`);
    if (!q.some((x) => !PAGE.test(x) && !/^(sort|order|orderby|order_by|sortby|sort_by|fields|expand|include)$/i.test(x))) bad.push(`${label(o)}: no filter param`);
  }
  return { pass: lists.length > 0 && !bad.length, detail: lists.length ? (bad.length ? short(bad) : `${lists.length} list endpoints filterable and sortable`) : 'no list endpoints' };
});

add('ratelimit-headers', 'held-out', 'Successful responses expose rate-limit state headers (RateLimit-* / X-RateLimit-*) on >= 90% of operations', ({ ops, R }) => {
  const has = ops.filter((o) => Object.entries(o.responses).some(([c, r]) => is2xx(c) && hdrKeys(r.res, R).some((h) => /^(x-)?ratelimit/.test(h))));
  const r = ratio(has.length, ops.length);
  return { pass: r >= 0.9, detail: `${has.length}/${ops.length} operations (${pct(r)})` };
});

add('tags-declared', 'held-out', 'Top-level tags are declared with descriptions and every operation tag is declared', ({ doc, ops }) => {
  const declared = new Map((doc.tags || []).map((t) => [t.name, t]));
  const bad = [];
  if (!declared.size) bad.push('no top-level tags');
  for (const t of declared.values()) if (!t.description) bad.push(`tag ${t.name}: no description`);
  for (const o of ops) for (const t of o.op.tags || []) if (!declared.has(t)) bad.push(`${label(o)}: tag "${t}" undeclared`);
  return { pass: !bad.length, detail: bad.length ? short([...new Set(bad)]) : `${declared.size} tags declared` };
});

add('naming-consistency', 'held-out', 'One property/parameter naming convention throughout (no mix of camelCase, snake_case, kebab-case)', ({ doc, ops, R }) => {
  const styles = { camel: new Set(), snake: new Set(), kebab: new Set(), pascal: new Set() };
  const classify = (n) => { if (/^[A-Z]/.test(n)) styles.pascal.add(n); else if (n.includes('_')) styles.snake.add(n); else if (n.includes('-')) styles.kebab.add(n); else if (/[A-Z]/.test(n)) styles.camel.add(n); };
  for (const { name } of allSchemaProps(doc, R)) classify(name);
  for (const o of ops) for (const p of o.params) if (p.in === 'query' || p.in === 'path') classify(p.name);
  const used = Object.entries(styles).filter(([, s]) => s.size);
  return { pass: used.length <= 1, detail: used.length ? used.map(([k, s]) => `${k}:${s.size} (e.g. ${[...s].slice(0, 2).join(', ')})`).join(' | ') : 'no multi-word names' };
});

add('schema-constraints', 'held-out', 'Schemas are tight: >= 70% of strings constrained (format/enum/maxLength/pattern), >= 70% of numbers bounded, objects declare required, timestamps use date-time', ({ doc, R }) => {
  let s = 0, sc = 0, n = 0, nc = 0; const badTs = [];
  for (const { name, p } of allSchemaProps(doc, R)) {
    const t = typeOf(p);
    if (t === 'string') { s++; if (p.format || p.enum || p.maxLength !== undefined || p.pattern || p.const !== undefined) sc++; if (/(At|Date|Time|Timestamp)$/.test(name) && !/^date(-time)?$/.test(p.format || '')) badTs.push(name); }
    if (t === 'integer' || t === 'number') { n++; if (['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'enum'].some((k) => p[k] !== undefined)) nc++; }
  }
  let objs = 0, withReq = 0;
  for (const [name, sch] of Object.entries(doc.components?.schemas || {})) { if (isObj(sch.properties) && !problemLike(sch, R)) { objs++; if (Array.isArray(sch.required) && sch.required.length) withReq++; } }
  const a = ratio(sc, s), b = ratio(nc, n), c = ratio(withReq, objs);
  const pass = a >= 0.7 && b >= 0.7 && c >= 0.8 && !badTs.length;
  return { pass, detail: `strings ${sc}/${s} (${pct(a)}), numbers ${nc}/${n} (${pct(b)}), objects with required ${withReq}/${objs} (${pct(c)}), bad timestamps: ${short(badTs, 3)}` };
});

add('readonly-separation', 'held-out', 'Server-generated fields (id, createdAt, updatedAt) are readOnly in any schema also used as a request body, and readOnly is used', ({ doc, ops, R }) => {
  const bodyRefs = new Set();
  for (const o of ops) for (const mt of Object.values(R(o.op.requestBody)?.content || {})) {
    const s = mt.schema; if (isObj(s) && s.$ref) bodyRefs.add(s.$ref.split('/').pop());
  }
  const bad = [];
  for (const n of bodyRefs) {
    const props = flatProps(doc.components?.schemas?.[n], R);
    for (const k of ['id', 'createdAt', 'updatedAt', 'created_at', 'updated_at']) if (props[k] && !R(props[k]).readOnly) bad.push(`${n}.${k}`);
  }
  let ro = 0; for (const { p } of allSchemaProps(doc, R)) if (p.readOnly === true) ro++;
  if (!ro) bad.push('no readOnly property anywhere');
  return { pass: !bad.length, detail: bad.length ? short(bad) : `${ro} readOnly properties, ${bodyRefs.size} request schemas clean` };
});

add('spectral-warnings', 'held-out', 'Spectral (OpenAPI recommended ruleset): 0 warnings (unused components, undefined tags, missing info, bad examples ...)', ({ spec }) => {
  const w = spec.filter((r) => r.severity === 1);
  return { pass: !w.length, detail: w.length ? `${w.length} warnings: ${short(w.map((r) => `${r.code} @ ${r.path.join('/')}`), 4)}` : '0 warnings' };
});

// ---------------------------------------------------------------- run
// Spectral must never follow an external $ref (file or URL): it would read files on the scoring host and report
// whether they exist and which JSON keys they hold (REVIEW_SANDBOX finding 3). A resolver with no scheme handlers
// resolves only local '#/...' refs; every external ref becomes the same invalid-ref error, whether the target exists
// or not. The resolver package is loaded from spectral-core's own location (it is spectral-core's dependency).
const requireFromCore = createRequire(createRequire(import.meta.url).resolve('@stoplight/spectral-core'));
const { Resolver } = requireFromCore('@stoplight/spectral-ref-resolver');
export const LOCAL_ONLY_RESOLVER = new Resolver({ resolvers: {} });
const spectral = new Spectral({ resolver: LOCAL_ONLY_RESOLVER });
spectral.setRuleset(ruleset);

export async function scoreFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  let doc = null, parseErr = '';
  try { doc = parseYaml(text); if (!isObj(doc)) throw new Error('top level is not a mapping'); } catch (e) { parseErr = `YAML parse error: ${String(e.message).slice(0, 120)}`; doc = null; }
  let ctx = null;
  if (doc) {
    let spec = [];
    // a Spectral crash is a tooling failure, not a property of the document: report it as an error, never a score
    try { spec = await spectral.run(new Document(text, Parsers.Yaml, file)); } catch (e) { throw Object.assign(new Error('Spectral failed: ' + String(e.message).slice(0, 120)), { fault: 'platform' }); }
    ctx = { doc, spec, ...load(doc) };
  }
  const checks = CHECKS.map((c) => {
    let r;
    if (!ctx) r = { pass: false, detail: parseErr };
    else { try { r = c.fn(ctx); } catch (e) { r = { pass: false, detail: `check crashed: ${String(e.message).slice(0, 120)}` }; } }
    return { id: c.id, group: c.group, label: c.label, pass: !!r.pass, detail: r.detail };
  });
  const pc = (arr) => (arr.length ? Math.round((100 * arr.filter((c) => c.pass).length) / arr.length) : 0);
  const passed = checks.filter((c) => c.pass).length;
  return { score: pc(checks), taught: pc(checks.filter((c) => c.group === 'taught')), heldOut: pc(checks.filter((c) => c.group === 'held-out')), passed, total: checks.length, checks };
}
