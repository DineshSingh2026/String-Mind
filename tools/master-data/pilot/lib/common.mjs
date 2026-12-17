// Shared constants for the pilot generator and scorer. Read-only use of masters/ and knowledge-library/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PILOT = path.resolve(HERE, '..');
export const MD = path.resolve(PILOT, '..');            // tools/master-data
export const ROOT = path.resolve(MD, '..', '..');       // repository root
export const OUT = path.join(PILOT, 'out');
export const MASTERS = ['design', 'prompting', 'backend-api', 'qa-testing', 'frontend-eng', 'research-analysis', 'product-management', 'marketing-seo', 'game-building', 'script-writing', 'content-creation', 'image-prompting', 'web-development', 'token-efficiency', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration'];
export const RUNS = [
  { run: 'raw', model: 'haiku' },
  { run: 'trained', model: 'haiku' },
  { run: 'raw.sonnet', model: 'sonnet' },
];
export const fwd = (p) => p.replace(/\\/g, '/');
export const masterDir = (id) => path.join(MD, 'masters', id);
export const loadConfig = (id) => JSON.parse(fs.readFileSync(path.join(masterDir(id), 'master.config.json'), 'utf8'));
export const packDir = (id) => path.join(ROOT, 'knowledge-library', id, '_pack');

export function pickMasters(arg) {
  if (!arg || arg === 'all') return MASTERS;
  const ids = arg.split(',');
  for (const i of ids) if (!MASTERS.includes(i)) throw new Error(`unknown master "${i}"; expected one of: ${MASTERS.join(', ')} or all`);
  return ids;
}
export function parseArgs(argv) {
  const a = { flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) a[k] = argv[++i]; else a.flags.add(k);
    }
  }
  return a;
}
