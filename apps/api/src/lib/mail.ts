/** One plain transactional email through Resend (RESEND_API_KEY + MAIL_FROM). Nothing is sent in tests. */
import { config } from './config.js';

export const mailConfigured = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM) && !config.isTest;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Returns false when no mail service is set up; throws when the service refuses the email. */
export async function sendLinkEmail(m: { to: string; subject: string; intro: string; button: string; url: string; outro: string }): Promise<boolean> {
  if (!mailConfigured()) return false;
  const text = [m.intro, '', m.url, '', m.outro, '', 'Neuralease.AI'].join('\n');
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#14183a">
<p style="font-family:Georgia,serif;font-size:24px;margin:0 0 16px">Neuralease.AI</p><p style="font-size:15px;line-height:1.6">${esc(m.intro)}</p>
<p style="margin:28px 0"><a href="${esc(m.url)}" style="background:#14183a;color:#fff;text-decoration:none;padding:14px 26px;border-radius:999px;font-weight:600;font-size:15px">${esc(m.button)}</a></p>
<p style="font-size:13px;line-height:1.6;color:#5d6072">${esc(m.outro)}</p></div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text, html }), signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
  return true;
}
