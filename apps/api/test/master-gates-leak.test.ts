/**
 * The fairness-gate term lists (master.config.json "gates", read only by apps/scorer/src/gates.mjs) are hidden: they
 * must never reach the bundle, the master list, any prompt the agent receives, or a gate detail.
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { feedbackPrompt, getBundle, lessonsPrompt, listMasters, postPrompt, practicePrompt, prePrompt } from '../src/modules/master-courses/bundle.js';
import type { MasterId } from '../src/modules/master-courses/types.js';

const ALL: MasterId[] = ['design', 'prompting', 'backend-api', 'qa-testing', 'frontend-eng', 'research-analysis', 'product-management', 'marketing-seo', 'game-building', 'script-writing', 'content-creation', 'image-prompting', 'web-development', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration'];
const config = (id: MasterId) => JSON.parse(fs.readFileSync(new URL(`../../../tools/master-data/masters/${id}/master.config.json`, import.meta.url), 'utf8')) as {
  gates: { _doc: string; briefs: Record<string, { name: string[]; terms: string[][] }> };
};
const MARKERS = /nameRequired|minFraction|spreadShare|"terms"\s*:|Fairness gates \(apps\/scorer/;

describe('hidden gate terms', () => {
  it('are not in any bundle or in the master list', () => {
    for (const id of ALL) {
      const raw = JSON.stringify(getBundle(id));
      expect(raw).not.toMatch(MARKERS);
      expect(raw).not.toContain(config(id).gates._doc);
    }
    expect(JSON.stringify(listMasters())).not.toMatch(MARKERS);
  });

  it('are not in any prompt for any brief', () => {
    for (const id of ALL) {
      const g = config(id).gates;
      for (const b of getBundle(id).briefs) {
        const prompts = [prePrompt(id, b), practicePrompt(id, b), postPrompt(id, b, 'a note'), lessonsPrompt(id),
          feedbackPrompt(id, b, [{ id: 'gate-on-brief', group: 'taught', label: 'Gate: the work answers the assigned brief', pass: false, detail: 'the work does not answer the assigned brief' }], 3)];
        const terms = JSON.stringify(g.briefs[b.id].terms);
        for (const p of prompts) {
          expect(p).not.toMatch(MARKERS);
          if (g.briefs[b.id].terms.length) expect(p).not.toContain(terms);
          expect(p).not.toContain(g._doc);
        }
      }
    }
  });
});
