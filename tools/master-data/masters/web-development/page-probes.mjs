// Browser probes run against each served page.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open(env, name, opts = {}) {
  const ctx = await env.browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, reducedMotion: opts.reducedMotion, serviceWorkers: 'block' });
  const rec = { errors: [], ext: [], bad: [] };
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(env.origin + '/') || /^(data|blob|about):/.test(u)) return r.continue();
    rec.ext.push(u.slice(0, 100)); return r.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(2500);
  page.on('console', (m) => { if (m.type() === 'error') rec.errors.push(m.text().slice(0, 140)); });
  page.on('pageerror', (e) => rec.errors.push('uncaught: ' + String(e.message).slice(0, 140)));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  page.on('response', (r) => { if (r.status() >= 400) rec.bad.push(`${r.status()} ${r.url().replace(env.origin, '')}`); });
  await page.goto(`${env.origin}/${name}`, { waitUntil: 'load', timeout: 5000 }).catch((e) => rec.errors.push('goto: ' + e.message.slice(0, 80)));
  await sleep(150);
  return { page, rec, ctx };
}

export const collect = () => {
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const attr = (s, a) => $$(s).map((e) => (e.getAttribute(a) || '').trim());
  const words = (root) => {
    if (!root) return '';
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const out = [];
    while (w.nextNode()) if (!w.currentNode.parentElement.closest('script,style,template')) out.push(w.currentNode.textContent);
    return out.join(' ').replace(/\s+/g, ' ').trim();
  };
  const links = (root) => (root ? $$('a[href]', root).map((a) => ({ href: a.getAttribute('href'), text: words(a) || a.getAttribute('aria-label') || '', current: a.getAttribute('aria-current') })) : []);
  const headerNav = document.querySelector('header nav') || document.querySelector('nav');
  const footers = $$('footer');
  const footer = footers[footers.length - 1] || null;
  const ids = $$('[id]').map((e) => e.id);
  const badGraphics = [];
  for (const i of $$('img')) if (!i.hasAttribute('alt') && i.getAttribute('role') !== 'presentation' && !i.closest('[aria-hidden=true]')) badGraphics.push('img without alt');
  for (const s of $$('svg')) {
    if (s.parentElement.closest('svg') || s.closest('[aria-hidden=true]')) continue;
    const named = (s.getAttribute('aria-label') || '').trim() || s.getAttribute('aria-labelledby') || [...s.children].some((c) => c.tagName.toLowerCase() === 'title' && c.textContent.trim());
    if (!(named && s.getAttribute('role') === 'img')) badGraphics.push('svg neither aria-hidden nor role=img with a name');
  }
  return {
    lang: document.documentElement.getAttribute('lang') || '',
    title: document.title.trim(),
    descs: attr('meta[name="description" i]', 'content'),
    h1: $$('h1').length,
    headings: $$('h1,h2,h3,h4,h5,h6').map((h) => +h.tagName[1]),
    header: $$('header').length, nav: $$('nav').length, main: $$('main').length, footer: footers.length,
    navLinks: links(headerNav), footerLinks: links(footer), mainLinks: links(document.querySelector('main')),
    refs: [...attr('a[href],area[href]', 'href'), ...attr('link[href]:not([rel~=canonical])', 'href'), ...attr('script[src],img[src],source[src],iframe[src],video[src],audio[src]', 'src'),
      ...attr('img[srcset],source[srcset]', 'srcset').flatMap((s) => s.split(',').map((x) => x.trim().split(/\s+/)[0])), ...attr('use[href]', 'href'), ...attr('form[action]', 'action').filter(Boolean)],
    assetRefs: [...attr('link[rel~=stylesheet],link[rel~=preload],link[rel~=icon],link[rel~=preconnect],link[rel~=dns-prefetch]', 'href'), ...attr('script[src],img[src],source[src],iframe[src],video[src],audio[src]', 'src')],
    sheets: attr('link[rel~=stylesheet]', 'href'), scripts: attr('script[src]', 'src'),
    external: $$('a[href]').filter((a) => /^(https?:)?\/\//i.test(a.getAttribute('href'))).map((a) => ({ href: a.getAttribute('href'), rel: a.getAttribute('rel') || '' })),
    ids, dupIds: [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))],
    names: $$('a[name]').map((a) => a.getAttribute('name')),
    canonical: attr('link[rel~=canonical]', 'href'),
    og: Object.fromEntries($$('meta[property^="og:"]').map((m) => [m.getAttribute('property'), (m.getAttribute('content') || '').trim()])),
    jsonld: $$('script[type="application/ld+json"]').map((s) => s.textContent),
    text: words(document.body),
    nodes: $$('*').length,
    styleAttrs: $$('[style]').length, styleTags: $$('style').map((s) => s.textContent),
    badGraphics,
    posTab: $$('[tabindex]').filter((e) => Number(e.getAttribute('tabindex')) > 0).length,
  };
};

export async function runAxe(env, page) {
  try {
    await page.evaluate(env.axe);
    return await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] })
      .then((r) => r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}(${v.nodes.length})`)));
  } catch (e) { return ['axe-failed: ' + e.message.slice(0, 60)]; }
}

export async function keyboardPass(page) {
  const total = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[inert]'); };
    const els = new Set([...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]')].filter((el) => !el.disabled && el.tabIndex >= 0 && vis(el)));
    window.__foc = [...document.querySelectorAll('*')].filter((el) => els.has(el));
    return new Set(window.__foc.map((el, i) => (el.type === 'radio' && el.name ? 'r:' + el.name : i))).size;
  });
  const order = [], keys = new Set();
  let invisible = 0, sampled = 0, skip = false;
  for (let i = 0; i < Math.min(60, total + 3); i++) {
    await page.keyboard.press('Tab');
    const probe = () => page.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const s = getComputedStyle(e); const r = e.getBoundingClientRect();
      const idx = window.__foc.indexOf(e);
      const href = e.getAttribute('href') || '';
      let target = false;
      if (e.tagName === 'A' && href.startsWith('#') && href.length > 1) {
        const t = document.getElementById(href.slice(1)); const m = document.querySelector('main');
        target = !!(t && m && (t === m || m.contains(t) || t.nextElementSibling === m));
      }
      return { idx, key: e.type === 'radio' && e.name ? 'r:' + e.name : idx,
        ring: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 && s.outlineColor !== 'rgba(0, 0, 0, 0)') || s.boxShadow !== 'none',
        onScreen: r.width > 4 && r.height > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && s.opacity !== '0' && s.clipPath === 'none', target };
    });
    let f = await probe();
    if (i === 0 && f && f.target) {
      if (!f.onScreen) { await sleep(300); f = await probe(); } // allow a slide-in transition
      skip = !!f?.onScreen;
    }
    if (!f || f.idx < 0) continue;
    if (keys.has(f.key)) break;
    keys.add(f.key); order.push(f.idx);
    if (sampled < 10) { sampled++; if (!f.ring) invisible++; }
  }
  let back = 0;
  for (let i = 1; i < order.length; i++) if (order[i] < order[i - 1]) back++;
  return { skip, sampled, invisible, total, reached: keys.size, back };
}

export const smallTargets = () => {
  const bad = [];
  for (const el of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]')) {
    const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || r.bottom < 0 || r.right < 0 || s.visibility === 'hidden') continue;
    if (s.display === 'inline' && el.tagName === 'A') continue;
    if (el.type === 'radio' || el.type === 'checkbox') { const l = el.labels && el.labels[0]; const b = l && l.getBoundingClientRect(); if (b && b.width >= 24 && b.height >= 24) continue; }
    if (r.width < 23.5 || r.height < 23.5) bad.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return bad;
};

/** Returns null when navigation is usable at the current (narrow) viewport, otherwise the reason. */
export async function mobileNav(page) {
  const state = () => page.evaluate(() => {
    const nav = document.querySelector('header nav') || document.querySelector('nav');
    if (!nav) return null;
    const links = [...nav.querySelectorAll('a[href]')];
    const shown = links.filter((a) => {
      const r = a.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && r.right > 0 && r.left < innerWidth && a.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    }).length;
    return { total: links.length, shown };
  });
  const s0 = await state();
  if (!s0 || s0.total < 2) return 'no navigation with links';
  if (s0.shown === s0.total) return null;
  const toggle = page.locator('header button[aria-expanded], nav button[aria-expanded], button[aria-controls][aria-expanded]').filter({ visible: true }).first();
  if (!(await toggle.count())) return `${s0.shown}/${s0.total} nav links visible and no visible button with aria-expanded`;
  if ((await toggle.getAttribute('aria-expanded')) !== 'false') return 'toggle does not start with aria-expanded="false"';
  const named = await toggle.evaluate((b) => !!(b.innerText.trim() || b.getAttribute('aria-label') || b.getAttribute('aria-labelledby')));
  if (!named) return 'menu toggle has no accessible name';
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const closedOverflow = await overflow();
  await toggle.focus(); await page.keyboard.press('Enter'); await sleep(450);
  const s1 = await state();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true' || s1.shown !== s1.total) return `after Enter: aria-expanded=${await toggle.getAttribute('aria-expanded')}, ${s1.shown}/${s1.total} links visible`;
  const added = (await overflow()) - closedOverflow;
  if (added > 1) return `opening the menu adds ${added}px of horizontal overflow`;
  await toggle.focus(); await page.keyboard.press('Space'); await sleep(450);
  const s2 = await state();
  if ((await toggle.getAttribute('aria-expanded')) !== 'false' || s2.shown === s2.total) return 'second key press does not close the menu';
  return null;
}
