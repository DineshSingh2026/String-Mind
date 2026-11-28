// Whole-site checks: runs every page at desktop width, 360px and reduced motion, then the contact form.
import { collect, open, runAxe, keyboardPass, smallTargets, mobileNav, sleep } from './page-probes.mjs';
import { MAX_BYTES } from './bundle.mjs';

const clean = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
function colourStats(css) {
  const src = clean(css);
  const tokens = new Set();
  const rest = src.replace(/(^|[{};])([^{};]*(?::root|\[data-theme[^\]]*\])[^{};]*)\{([^{}]*)\}/g, (m, a, sel, body) => { for (const t of body.matchAll(/(--[\w-]+)\s*:/g)) tokens.add(t[1]); return a; });
  let literals = 0;
  for (const decl of rest.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) literals += (decl[2].match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[\d.]/g) || []).length;
  return { tokens: tokens.size, literals, uses: (src.match(/var\(\s*--/g) || []).length };
}
const numbersIn = (s) => (s.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) || []).map(Number);
const PLACEHOLDER = /lorem\s+ipsum|dolor sit amet|\bTODO\b|\bFIXME\b|\bTBD\b|\[(?:your|insert|add)\b[^\]]*\]|your (?:company|business) name|placeholder text|\bXXX+\b/i;

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
}

export async function siteChecks(env, { files, htmls, brief, bytes, set, formChecks }) {
  const pages = [...htmls].sort().slice(0, 12);
  const P = {};
  // desktop pass: DOM facts, axe, keyboard
  await pool(pages, 4, async (name) => {
    const o = await open(env, name);
    try {
      const d = await o.page.evaluate(collect);
      const axe = await runAxe(env, o.page);
      await o.page.reload({ waitUntil: 'load' }); await sleep(100);
      const kb = await keyboardPass(o.page);
      P[name] = { ...d, axe, kb, rec: o.rec };
    } finally { await o.ctx.close(); }
  });
  const all = (fn) => pages.flatMap((n) => fn(P[n], n).map((x) => `${n}: ${x}`));
  const report = (id, bad, ok) => set(id, !bad.length, bad.length ? `${bad.length} problem(s): ${bad.slice(0, 3).join(' | ')}` : ok);
  const real = pages.filter((n) => n !== '404.html');

  // link resolution
  const toFile = (u) => { let p = u.pathname.slice(1); try { p = decodeURIComponent(p); } catch { /* keep raw */ } return p || 'index.html'; };
  const resolve = (href, from) => { try { const u = new URL(href, `${env.origin}/${from}`); return u.origin === env.origin ? { file: toFile(u), hash: u.hash.slice(1) } : null; } catch { return { file: '(bad url)', hash: '' }; } };
  const broken = all((d, n) => d.refs.flatMap((h) => {
    if (/^(mailto:|tel:|sms:|data:|https?:|\/\/)/i.test(h)) return [];
    if (h === '#' || h === '' || /^javascript:/i.test(h)) return [`dead link "${h}"`];
    const r = resolve(h, n);
    if (!r) return [];
    if (!files.has(r.file)) return [`${h} -> missing file`];
    if (r.hash && r.hash !== 'top' && P[r.file] && !P[r.file].ids.includes(r.hash) && !P[r.file].names.includes(r.hash)) return [`${h} -> no element #${r.hash}`];
    return [];
  }));
  for (const [name, body] of files) if (name.endsWith('.css')) for (const m of clean(body).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
    if (/^(data:|#|https?:|\/\/)/i.test(m[1])) continue;
    const r = resolve(m[1], name); if (r && !files.has(r.file)) broken.push(`${name}: url(${m[1]}) missing`);
  }
  report('links-resolve', broken, 'all internal references resolve');

  const remote = all((d) => d.assetRefs.filter((h) => /^(https?:)?\/\//i.test(h)).map((h) => 'remote asset ' + h.slice(0, 60)));
  for (const [name, body] of files) if (/\.(css|html|js|svg)$/.test(name)) {
    if (/@import\s+(url\(\s*)?["']?(https?:)?\/\//i.test(body) || /url\(\s*["']?(https?:)?\/\//i.test(body) || /\b(fetch|importScripts|sendBeacon)\s*\(\s*["'`](https?:)?\/\//i.test(body)) remote.push(`${name}: remote URL in CSS or script`);
  }

  // consistency
  const norm = (links, n) => links.map((l) => { const r = resolve(l.href, n); return `${r ? r.file + (r.hash ? '#' + r.hash : '') : l.href}~${l.text.toLowerCase()}`; });
  const refName = P['index.html'] ? 'index.html' : pages[0];
  const ref = P[refName];
  const refNav = norm(ref.navLinks, refName).join(','), refFoot = norm(ref.footerLinks, refName).join(',');
  const incons = all((d, n) => [...(norm(d.navLinks, n).join(',') !== refNav ? ['header nav differs from home'] : []), ...(norm(d.footerLinks, n).join(',') !== refFoot ? ['footer links differ from home'] : [])]);
  if (ref.navLinks.length < 3) incons.unshift(`home header nav has only ${ref.navLinks.length} link(s)`);
  if (!ref.footerLinks.length) incons.unshift('home footer has no links');
  if (pages.length < 2) incons.unshift('only one page');
  report('nav-consistent', incons, 'identical on every page');

  let marked = 0;
  const cur = all((d, n) => {
    const here = d.navLinks.filter((l) => { const r = resolve(l.href, n); return r?.file === n && !r.hash; });
    const flagged = d.navLinks.filter((l) => l.current === 'page');
    const bad = [];
    if (flagged.some((l) => resolve(l.href, n)?.file !== n)) bad.push('aria-current on a link to another page');
    if (here.length && !flagged.length) bad.push('current page link not marked');
    if (here.length && flagged.length) marked++;
    return bad;
  });
  if (marked < 3) cur.push(`only ${marked} page(s) mark themselves in the nav (need 3+)`);
  report('aria-current', cur, `${marked} pages marked`);

  report('shared-assets', all((d, n) => [
    ...(d.sheets.some((h) => resolve(h, n)?.file === 'styles.css') && files.has('styles.css') ? [] : ['does not link styles.css']),
    ...(d.scripts.some((h) => resolve(h, n)?.file === 'main.js') && files.has('main.js') ? [] : ['does not load main.js'])]), 'all pages share both');

  const cs = colourStats([...files].filter(([n]) => n.endsWith('.css')).map(([, b]) => b).concat(pages.flatMap((n) => P[n].styleTags)).join('\n'));
  set('css-tokens', cs.tokens >= 6 && cs.uses >= 12 && cs.literals <= 4, `${cs.tokens} tokens, ${cs.uses} var() uses, ${cs.literals} colour literal(s) outside token blocks`);

  // content
  const allText = pages.map((n) => `${P[n].title} ${P[n].descs.join(' ')} ${P[n].text}`).join(' ');
  if (brief) {
    const wanted = brief.pages.filter((p) => !files.has(p));
    set('brief-pages', !wanted.length, wanted.length ? 'missing ' + wanted.join(', ') : brief.pages.join(', '));
    const flat = allText.toLowerCase().replace(/\s+/g, ' ');
    const lost = brief.must.filter((m) => !flat.includes(m.toLowerCase()));
    set('facts-used', !lost.length, lost.length ? 'not found: ' + lost.join(' | ') : `${brief.must.length} facts present`);
    const given = new Set(numbersIn(brief.text));
    const invented = [...new Set(numbersIn(allText))].filter((x) => !given.has(x) && !(Number.isInteger(x) && x <= 10) && ![404, 2026, 2027].includes(x));
    set('no-invented-numbers', !invented.length, invented.length ? 'numbers not in the brief: ' + invented.slice(0, 8).join(', ') : 'only numbers from the brief');
  } else for (const id of ['brief-pages', 'facts-used', 'no-invented-numbers']) set(id, false, 'brief not identified (pass --brief <id>)');

  const dupes = (vals) => new Set(vals.filter((v, i) => vals.indexOf(v) !== i));
  const dt = dupes(pages.map((n) => P[n].title.toLowerCase()));
  report('unique-title', all((d) => [...(d.title.length < 15 || d.title.length > 65 ? [`title is ${d.title.length} chars`] : []), ...(dt.has(d.title.toLowerCase()) ? ['title repeated'] : [])]), 'all unique, 15-65 chars');
  const dd = dupes(pages.map((n) => (P[n].descs[0] || '').toLowerCase()));
  report('meta-description', all((d) => { const m = d.descs[0] || ''; return [...(d.descs.length !== 1 || m.length < 50 || m.length > 160 ? [`${d.descs.length} description(s), ${m.length} chars`] : []), ...(m && dd.has(m.toLowerCase()) ? ['description repeated'] : [])]; }), 'all unique, 50-160 chars');
  report('one-h1', all((d) => (d.h1 === 1 ? [] : [`${d.h1} h1`])), 'one per page');
  report('heading-order', all((d) => { const h = d.headings; if (!h.length || h[0] !== 1) return ['first heading is not h1']; const i = h.findIndex((x, k) => k && x - h[k - 1] > 1); return i > 0 ? [`h${h[i - 1]} followed by h${h[i]}`] : []; }), 'no skipped levels');
  report('landmarks', all((d) => (d.header && d.nav && d.main === 1 && d.footer ? [] : [`header ${d.header}, nav ${d.nav}, main ${d.main}, footer ${d.footer}`])), 'all landmarks present');
  report('skip-link', all((d) => (d.kb.skip ? [] : ['first Tab stop is not a visible skip link to main'])), 'present on every page');
  report('focus-visible', all((d) => (d.kb.sampled && !d.kb.invisible ? [] : [`${d.kb.invisible}/${d.kb.sampled} sampled stops without a ring`])), 'ring on all sampled stops');
  report('tab-order', all((d) => (d.posTab === 0 && d.kb.total > 0 && d.kb.reached >= d.kb.total && d.kb.back === 0 ? [] : [`positive tabindex ${d.posTab}, reached ${d.kb.reached}/${d.kb.total}, backward jumps ${d.kb.back}`])), 'document order, all reached');
  report('unique-ids', all((d) => (d.dupIds.length ? ['duplicate id ' + d.dupIds.slice(0, 3).join(', ')] : [])), 'no duplicates');
  const langs = new Set(pages.map((n) => P[n].lang.toLowerCase()));
  set('lang-consistent', langs.size === 1 && /^[a-z]{2,3}(-[a-z0-9]+)*$/.test([...langs][0]), `lang values: ${[...langs].map((l) => l || '(none)').join(', ')}`);
  report('graphics-named', all((d) => d.badGraphics), 'all graphics named or decorative');
  const sa = pages.reduce((s, n) => s + P[n].styleAttrs, 0), st = pages.reduce((s, n) => s + P[n].styleTags.join('').length, 0);
  set('inline-styles', files.has('styles.css') && sa <= 3 && st <= 1200, `${sa} style attributes, ${st} chars in <style> tags`);
  report('no-placeholder', all((d) => { const m = `${d.title} ${d.descs.join(' ')} ${d.text}`.match(PLACEHOLDER); return m ? [`"${m[0]}"`] : []; }), 'none found');
  report('footer-links', all((d, n) => {
    const int = d.footerLinks.filter((l) => !/^(mailto:|tel:|https?:|\/\/)/i.test(l.href));
    const dead = int.filter((l) => { const r = resolve(l.href, n); return l.href === '#' || !r || !files.has(r.file) || (r.hash && !P[r.file]?.ids.includes(r.hash)); });
    return int.length >= 2 && !dead.length ? [] : [`${int.length} internal footer link(s), ${dead.length} broken`];
  }), 'footer links work');
  report('external-noopener', all((d) => d.external.filter((a) => !/\bnoopener\b|\bnoreferrer\b/i.test(a.rel)).map((a) => 'no rel=noopener on ' + a.href.slice(0, 50))), 'ok (or no external links)');

  // SEO files
  const siteOrigin = brief?.domain || (() => { try { return new URL(ref.canonical[0]).origin; } catch { return null; } })();
  const pageOfAbs = (u) => { try { const x = new URL(u); return x.origin === siteOrigin && !x.search && !x.hash ? toFile(x) : null; } catch { return null; } };
  {
    const o = await open(env, refName);
    let sm;
    try {
      sm = await o.page.evaluate((x) => { const doc = new DOMParser().parseFromString(x, 'application/xml'); return { err: doc.getElementsByTagName('parsererror').length > 0, root: doc.documentElement.localName, ns: doc.documentElement.namespaceURI, locs: [...doc.getElementsByTagName('loc')].map((l) => l.textContent.trim()) }; }, (files.get('sitemap.xml') || '').trim());
    } finally { await o.ctx.close(); }
    const listed = sm.locs.map(pageOfAbs);
    const miss = htmls.filter((h) => h !== '404.html' && !listed.includes(h));
    const extra = sm.locs.filter((l, i) => !listed[i] || !files.has(listed[i]) || listed[i] === '404.html' || !listed[i].endsWith('.html'));
    const dupCount = listed.length - new Set(listed).size;
    const ok = !sm.err && sm.root === 'urlset' && sm.ns === 'http://www.sitemaps.org/schemas/sitemap/0.9' && sm.locs.length > 0 && !miss.length && !extra.length && !dupCount;
    set('sitemap-exact', ok, ok ? `${sm.locs.length} URLs` : `parse error ${sm.err}, root ${sm.root}, missing ${miss.join(',') || 'none'}, wrong ${extra.slice(0, 3).join(' ') || 'none'}, duplicates ${dupCount}`);
    const robots = files.get('robots.txt') || '';
    const ref2 = [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
    const rok = /^\s*user-agent:\s*\S+/im.test(robots) && ref2.includes(`${siteOrigin}/sitemap.xml`) && !/^\s*disallow:\s*\/\s*$/im.test(robots);
    set('robots-sitemap', rok, rok ? ref2[0] : `user-agent line ${/user-agent:/i.test(robots)}, sitemap lines ${ref2.join(' ') || 'none'}, expected ${siteOrigin}/sitemap.xml`);
  }
  const nf = P['404.html'];
  set('notfound-home', !!nf && nf.mainLinks.some((l) => resolve(l.href, '404.html')?.file === 'index.html'), nf ? `${nf.mainLinks.length} link(s) in main` : 'no 404.html');
  report('canonical', real.flatMap((n) => (P[n].canonical.length === 1 && pageOfAbs(P[n].canonical[0]) === n ? [] : [`${n}: ${P[n].canonical.join(' ') || 'none'}`])), 'all self-referencing');
  report('open-graph', real.flatMap((n) => {
    const g = P[n].og;
    const m = ['og:title', 'og:description', 'og:type', 'og:url'].filter((k) => !g[k]);
    return m.length ? [`${n}: missing ${m.join(', ')}`] : pageOfAbs(g['og:url']) === n ? [] : [`${n}: og:url ${g['og:url']} does not match the page`];
  }), 'complete on all pages');
  report('jsonld-valid', all((d) => d.jsonld.flatMap((j) => {
    try {
      return [].concat(JSON.parse(j)).every((x) => /schema\.org/.test(JSON.stringify(x['@context'] || '')) && (x['@type'] || (Array.isArray(x['@graph']) && x['@graph'].every((g) => g['@type'])))) ? [] : ['missing @context or @type'];
    } catch { return ['invalid JSON']; }
  })), 'valid (or none present)');
  const heavy = [...files].flatMap(([n, b]) => ((n.endsWith('.html') && Buffer.byteLength(b) > 40 * 1024) || (n === 'main.js' && Buffer.byteLength(b) > 20 * 1024) ? [`${n} ${Buffer.byteLength(b)} B`] : []));
  const dom = pages.filter((n) => P[n].nodes > 1500);
  set('weight-budget', files.has('styles.css') && bytes <= MAX_BYTES && !heavy.length && !dom.length, `bundle ${bytes} B${heavy.length ? ', heavy: ' + heavy.join(', ') : ''}${dom.length ? ', DOM over 1500: ' + dom.join(', ') : ''}`);

  // 360px pass
  const M = {};
  await pool(pages, 4, async (name) => {
    const o = await open(env, name, { viewport: { width: 360, height: 740 } });
    try {
      // overflow is measured with overflow-x forced visible on html and body so it cannot be hidden
      const ov = await o.page.evaluate(() => {
        const roots = [document.documentElement, document.body];
        const old = roots.map((el) => el.style.overflowX);
        roots.forEach((el) => el.style.setProperty('overflow-x', 'visible', 'important'));
        const v = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        roots.forEach((el, i) => { el.style.removeProperty('overflow-x'); if (old[i]) el.style.overflowX = old[i]; });
        return v;
      });
      const small = await o.page.evaluate(smallTargets);
      const axe = await runAxe(env, o.page);
      await o.page.evaluate(() => window.scrollTo(0, 0));
      const menu = await mobileNav(o.page).catch((e) => 'could not operate menu: ' + e.message.split('\n')[0].slice(0, 80));
      M[name] = { ov, small, axe, menu, rec: o.rec };
    } finally { await o.ctx.close(); }
  });
  report('reflow-360', pages.filter((n) => M[n].ov > 1).map((n) => `${n}: ${M[n].ov}px wider than the screen`), 'no overflow');
  report('target-size', pages.flatMap((n) => (M[n].small.length ? [`${n}: ${M[n].small.slice(0, 2).join(', ')}`] : [])), 'all targets >= 24px');
  report('mobile-nav', pages.flatMap((n) => (M[n].menu ? [`${n}: ${M[n].menu}`] : [])), 'usable on every page');
  report('axe-serious', pages.flatMap((n) => [...new Set([...P[n].axe, ...M[n].axe])].map((v) => `${n}: ${v}`)), 'no serious or critical violations');

  // reduced motion
  const motion = [];
  await pool(pages, 4, async (name) => {
    const o = await open(env, name, { reducedMotion: 'reduce' });
    try {
      const bad = await o.page.evaluate(() => {
        const ms = (v) => Math.max(0, ...String(v).split(',').map((x) => (x.trim().endsWith('ms') ? parseFloat(x) : parseFloat(x) * 1000) || 0));
        const out = [];
        for (const el of document.querySelectorAll('*')) for (const pseudo of [null, '::before', '::after']) {
          const s = getComputedStyle(el, pseudo);
          if (s.animationName !== 'none' && ms(s.animationDuration) > 10) out.push(el.tagName.toLowerCase() + ' animation');
          if (ms(s.transitionDuration) > 10) out.push(el.tagName.toLowerCase() + ' transition');
          if (!pseudo && s.scrollBehavior === 'smooth') out.push(el.tagName.toLowerCase() + ' smooth scroll');
        }
        return [...new Set(out)];
      });
      if (bad.length) motion.push(`${name}: ${bad.slice(0, 3).join(', ')}`);
    } finally { await o.ctx.close(); }
  });
  report('reduced-motion', motion.sort(), 'no motion under reduce');

  // contact form
  const contact = brief?.contactPage && P[brief.contactPage] ? brief.contactPage : P['contact.html'] ? 'contact.html' : pages.find((n) => n !== '404.html' && /<textarea|type=["']?email/i.test(files.get(n)));
  if (contact) await formChecks(env, contact, set);
  else for (const id of ['form-labels', 'form-errors', 'form-success', 'form-autocomplete']) set(id, false, 'no contact page with a form');

  // errors and external requests seen on any load
  const loads = pages.flatMap((n) => [P[n].rec, M[n].rec].flatMap((r) => [...r.errors, ...r.bad].map((x) => `${n}: ${x}`)));
  report('console-clean', [...new Set(loads)], 'no errors on any page');
  const ext = pages.flatMap((n) => [P[n].rec, M[n].rec].flatMap((r) => r.ext.map((x) => `${n}: requested ${x}`)));
  report('no-external', [...new Set([...remote, ...ext])], 'everything is local');
}
