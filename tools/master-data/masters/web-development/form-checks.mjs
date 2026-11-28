// Contact form behaviour: labels, autocomplete, accessible errors, success without leaving the page.
import { open, sleep } from './page-probes.mjs';

const SUBMIT = '[data-hm-form] button:not([type=button]):not([type=reset]), [data-hm-form] input[type=submit]';

const formInfo = () => {
  const forms = [...document.querySelectorAll('form')];
  const form = forms.find((f) => f.querySelector('textarea,input[type=email]')) || forms[0];
  if (!form) return null;
  form.setAttribute('data-hm-form', '1');
  const fields = [...form.querySelectorAll('input,select,textarea')].filter((e) => !['hidden', 'submit', 'button', 'reset', 'image'].includes(e.type));
  return fields.map((e, i) => {
    e.setAttribute('data-hm-field', String(i));
    const labelled = !!((e.labels && [...e.labels].some((l) => l.textContent.trim())) || (e.getAttribute('aria-label') || '').trim() || (e.getAttribute('aria-labelledby') || '').split(/\s+/).some((id) => id && document.getElementById(id)?.textContent.trim()));
    return { i, tag: e.tagName.toLowerCase(), type: e.type, hint: `${e.name} ${e.id} ${e.labels?.[0]?.textContent || ''}`.toLowerCase(), autocomplete: e.getAttribute('autocomplete') || '', labelled, honeypot: e.tabIndex < 0 };
  });
};

const errorState = () => {
  const vis = (el) => !!el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().height > 1;
  const txt = (el) => (el.innerText || '').trim();
  const described = [...document.querySelectorAll('[data-hm-field]')].filter((e) => {
    if (e.getAttribute('aria-invalid') !== 'true') return false;
    const ids = `${e.getAttribute('aria-describedby') || ''} ${e.getAttribute('aria-errormessage') || ''}`.split(/\s+/).filter(Boolean);
    return ids.some((id) => { const t = document.getElementById(id); return vis(t) && txt(t).length >= 3; });
  }).map((e) => Number(e.getAttribute('data-hm-field')));
  const alerts = [...document.querySelectorAll('[role=alert],[aria-live=assertive]')].filter(vis).map(txt).filter((t) => t.length >= 8);
  const statuses = [...document.querySelectorAll('[role=status],[aria-live=polite],output')].filter(vis).map(txt).filter((t) => t.length >= 8);
  return { described, alerts, statuses };
};

function sampleValue(f) {
  const byType = { email: 'alex@example.com', tel: '07000 000000', url: 'https://example.com', number: '2', range: '2', date: '2027-03-15', time: '10:30', 'datetime-local': '2027-03-15T10:30', month: '2027-03', week: '2027-W11', color: '#000000' };
  if (byType[f.type]) return byType[f.type];
  if (f.tag === 'textarea') return 'Hello, I would like to know more about this. Thank you very much.';
  if (/mail/.test(f.hint)) return 'alex@example.com';
  if (/phone|tel/.test(f.hint)) return '07000000000';
  return 'Alex Morgan';
}

async function fill(page, fields) {
  for (const f of fields) {
    if (f.honeypot) continue;
    const l = page.locator(`[data-hm-field="${f.i}"]`);
    if (f.tag === 'select') {
      const v = await l.evaluate((s) => [...s.options].filter((o) => o.value && !o.disabled).map((o) => o.value)[0]);
      if (v) await l.selectOption(v);
    } else if (f.type === 'checkbox' || f.type === 'radio') await l.check();
    else if (f.type !== 'file') await l.fill(sampleValue(f));
  }
}

function watchLeave(page) {
  const w = { navs: 0 };
  page.on('request', (r) => { if ((r.isNavigationRequest() && r.frame() === page.mainFrame()) || r.method() !== 'GET') w.navs++; });
  return w;
}

export async function formChecks(env, name, set) {
  const o = await open(env, name);
  try {
    const { page } = o;
    const fields = await page.evaluate(formInfo);
    if (!fields || fields.length < 2) { for (const id of ['form-labels', 'form-errors', 'form-success', 'form-autocomplete']) set(id, false, 'no contact form with 2+ fields'); return; }
    const unl = fields.filter((f) => !f.labelled && !f.honeypot);
    set('form-labels', !unl.length, unl.length ? `unlabelled: ${unl.map((f) => f.hint.trim() || f.type).slice(0, 4).join(', ')}` : `${fields.length} fields labelled`);

    const wrong = [];
    for (const f of fields.filter((x) => !x.honeypot && x.tag === 'input')) {
      const ac = f.autocomplete.toLowerCase().split(/\s+/).pop();
      if (f.type === 'email') { if (ac !== 'email') wrong.push('email'); }
      else if (f.type === 'tel') { if (!/^tel/.test(ac)) wrong.push('tel'); }
      else if (f.type === 'text' && /\bname\b|your-?name|full.?name|first|last|surname/.test(f.hint) && !/company|business|organi|project|dog|pet|child/.test(f.hint)) { if (!/^(name|given-name|family-name|nickname)$/.test(ac)) wrong.push('name'); }
    }
    const typed = fields.some((f) => f.type === 'email');
    set('form-autocomplete', typed && !wrong.length, !typed ? 'no input type="email" in the form' : wrong.length ? `missing or wrong autocomplete: ${wrong.join(', ')}` : 'autocomplete tokens correct');

    const watch = watchLeave(page);
    const doSubmit = async () => { await page.locator(SUBMIT).first().click(); await sleep(400); };
    const none = { described: [], alerts: [], statuses: [] };
    try {
      await doSubmit();
      const empty = await page.evaluate(errorState).catch(() => none);
      const emptyOk = watch.navs === 0 && (empty.described.length > 0 || empty.alerts.length > 0);
      let invalidOk = false, invalidWhy = 'not tried (no email field, or the empty submit left the page)';
      const email = fields.find((f) => f.type === 'email' || /mail/.test(f.hint));
      if (email && watch.navs === 0) {
        await fill(page, fields);
        await page.locator(`[data-hm-field="${email.i}"]`).fill('not-an-email');
        await doSubmit();
        const bad = await page.evaluate(errorState).catch(() => none);
        invalidOk = watch.navs === 0 && (bad.described.includes(email.i) || bad.alerts.some((a) => /e-?mail/i.test(a)));
        invalidWhy = invalidOk ? 'email error shown' : 'no error tied to the invalid email';
      }
      set('form-errors', emptyOk && invalidOk, `empty submit: ${watch.navs ? 'left the page' : `${empty.described.length} described invalid field(s), ${empty.alerts.length} alert(s)`}; invalid email: ${invalidWhy}`);
    } catch (e) { set('form-errors', false, 'could not submit: ' + e.message.split('\n')[0].slice(0, 100)); }
  } finally { await o.ctx.close(); }

  // success path on a fresh page
  const s = await open(env, name);
  try {
    const { page, rec } = s;
    const fields = await page.evaluate(formInfo);
    if (!fields || fields.length < 2) return;
    const before = await page.evaluate(errorState);
    const beforeText = new Set(before.statuses);
    const watch = watchLeave(page);
    try {
      await fill(page, fields);
      await page.locator(SUBMIT).first().click();
      let after = { described: [], alerts: [], statuses: [] }, fresh = [];
      for (let i = 0; i < 12 && !fresh.length; i++) {
        await sleep(150);
        after = await page.evaluate(errorState).catch(() => after);
        fresh = after.statuses.filter((t) => !beforeText.has(t));
      }
      await sleep(200);
      const ok = watch.navs === 0 && fresh.length > 0 && after.described.length === 0 && !rec.bad.length && !rec.errors.length && !rec.ext.length;
      set('form-success', ok, ok ? `status: ${fresh[0].slice(0, 80)}` : `navigations or non-GET requests ${watch.navs}, new status messages ${fresh.length}, fields still invalid ${after.described.length}, failed requests ${rec.bad.length + rec.ext.length}, errors ${rec.errors.length}`);
    } catch (e) { set('form-success', false, 'could not complete the form: ' + e.message.split('\n')[0].slice(0, 100)); }
  } finally { await s.ctx.close(); }
}
