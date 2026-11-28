/**
 * Contract adapter: exposes scoreFile(file) for the design master by wrapping bench/checks.mjs,
 * which needs a browser handle. This wrapper launches and closes headless Chrome itself.
 * Deterministic, no model, no network (external requests are blocked and counted by the bench checks).
 */
import path from 'node:path';
import { launch, scoreFile as benchScore } from '../../bench/checks.mjs';

export async function scoreFile(file) {
  const browser = await launch();
  try { return await benchScore(browser, path.resolve(file), null); }
  finally { await browser.close(); }
}
