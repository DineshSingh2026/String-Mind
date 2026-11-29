/**
 * License gate for master-data sources. Pure functions, no I/O, so they are unit-tested (license.test.mjs).
 *
 * Policy: only permissive licences are accepted. Anything non-commercial, share-alike, copyleft (GPL family),
 * restricted-use (OpenRAIL), unknown or unclear is REJECTED, never guessed. Accepted licences that require
 * attribution (MIT, Apache-2.0, BSD, CC-BY, W3C, OGL, ...) are recorded in provenance so we can credit the source.
 */

// Reject patterns win over accept patterns (a repo that mentions NonCommercial anywhere is not safe to auto-accept).
const REJECT = [
  [/GNU\s+(Affero\s+|Lesser\s+|Library\s+)?General\s+Public\s+License/i, 'GPL-family (copyleft)'],
  [/Non-?\s?Commercial/i, 'non-commercial'],
  [/Share-?\s?Alike/i, 'share-alike'],
  [/Open\s?RAIL|Responsible\s+AI\s+License/i, 'use-restricted (RAIL)'],
  [/Server\s+Side\s+Public\s+License|Business\s+Source\s+License|Commons\s+Clause|Elastic\s+License/i, 'source-available (not open)'],
];

// [pattern, SPDX-ish id, note]
const ACCEPT = [
  [/Apache\s+License[\s\S]{0,40}Version\s+2\.0/i, 'Apache-2.0', 'attribution'],
  [/Permission is hereby granted, free of charge/i, 'MIT', 'attribution'],
  [/Redistribution and use in source and binary forms/i, 'BSD', 'attribution'],
  [/Permission to use, copy, modify, and\/or distribute this software for any purpose/i, 'ISC', 'attribution'],
  [/free and unencumbered software released into the public domain/i, 'Unlicense', ''],
  [/CC0\s*1\.0|Creative Commons Zero|CC0-1\.0/i, 'CC0-1.0', ''],
  [/work of the United States government[\s\S]{0,300}public domain|in the public domain within the United States/i, 'public-domain-us-gov', ''],
  [/Mozilla Public License,?\s+(Version\s+|v\.?\s*)?2\.0/i, 'MPL-2.0', 'attribution; file-level copyleft (do not modify and redistribute their files)'],
  [/Creative Commons Attribution 4\.0|CC-BY-4\.0/i, 'CC-BY-4.0', 'attribution'],
  [/W3C\s+(Software\s+and\s+Document|Software|Document)\s+(Notice\s+and\s+)?License|w3\.org\/Consortium\/Legal/i, 'W3C', 'attribution'],
  [/Open Government Licen[cs]e/i, 'OGL-3.0', 'attribution'],
];

/** Classify the text of a LICENSE / COPYING file. */
export function classifyLicenseText(text) {
  const t = String(text || '');
  if (t.trim().length < 20) return { verdict: 'unknown', spdx: [], reason: 'no licence text found' };
  // The MPL-2.0 text itself names the GNU licences (its "Secondary License" clause); that is not a GPL licence.
  const isMpl = /Mozilla Public License,?\s+(Version\s+|v\.?\s*)?2\.0/i.test(t);
  const rejected = REJECT.filter(([re, why]) => !(isMpl && why.startsWith('GPL-family')) && re.test(t)).map(([, why]) => why);
  if (rejected.length) return { verdict: 'reject', spdx: [], reason: rejected.join(', ') };
  const hits = ACCEPT.filter(([re]) => re.test(t));
  if (!hits.length) return { verdict: 'unknown', spdx: [], reason: 'licence text not recognised (manual review needed)' };
  return { verdict: 'accept', spdx: hits.map((h) => h[1]), reason: hits.map((h) => h[2]).filter(Boolean).join('; ') };
}

const PERMISSIVE_IDS = new Set([
  'mit', 'apache-2.0', 'bsd', 'bsd-2-clause', 'bsd-3-clause', 'isc', 'unlicense', 'cc0-1.0', 'cc-by-4.0', 'cc-by-3.0',
  'mpl-2.0', 'zlib', 'wtfpl', 'bsl-1.0', 'pddl', 'odc-by', 'cdla-permissive-1.0', 'cdla-permissive-2.0',
]);

/** Classify an SPDX-style id (package.json "license" field, Hugging Face card "license"). */
export function classifySpdxId(id) {
  const v = String(id || '').trim().toLowerCase();
  if (!v) return { verdict: 'unknown', spdx: [], reason: 'no licence declared' };
  if (PERMISSIVE_IDS.has(v)) return { verdict: 'accept', spdx: [v], reason: 'attribution' };
  if (/(^|-)nc(-|$)|noncommercial|-sa(-|$)|sharealike|gpl|openrail|rail|agpl/.test(v)) return { verdict: 'reject', spdx: [v], reason: `restricted licence "${v}"` };
  return { verdict: 'unknown', spdx: [v], reason: `licence "${v}" not on the permissive list (manual review needed)` };
}

/** Hugging Face cardData.license may be a string or an array; every listed licence must be permissive. */
export function classifyHfLicense(license) {
  const list = (Array.isArray(license) ? license : [license]).filter(Boolean);
  if (!list.length) return { verdict: 'unknown', spdx: [], reason: 'dataset card declares no licence' };
  const results = list.map(classifySpdxId);
  if (results.every((r) => r.verdict === 'accept')) return { verdict: 'accept', spdx: list.map(String), reason: 'attribution' };
  const bad = results.find((r) => r.verdict !== 'accept');
  return { verdict: bad.verdict, spdx: list.map(String), reason: bad.reason };
}
