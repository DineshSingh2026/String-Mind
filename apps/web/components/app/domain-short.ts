/** Short domain names for cards and chips: copy is shortened, never clipped. */
const SHORT: Record<string, string> = {
  'Research & Information Retrieval': 'Research & Info Retrieval',
  'Programming & Software Development': 'Software Development',
  'Mathematics & Logical Reasoning': 'Math & Logic',
  'Healthcare Knowledge & Research': 'Healthcare Research',
  'Cybersecurity & Technology': 'Cybersecurity',
  'Automation & Workflow Management': 'Automation & Workflows',
  'Telecommunications & Networks': 'Telecom & Networks',
  'Biotechnology & Genomics': 'Biotech & Genomics',
  'Climate & Environmental Science': 'Climate Science',
  'Real Estate & Urban Planning': 'Real Estate & Urban',
  'Library & Archival Science': 'Library Science',
  'Art History & Music Theory': 'Art & Music Theory',
  'Sales & Customer Support': 'Sales & Support',
  'Design & Creative Work': 'Design & Creative',
  'Maritime & Navigation': 'Maritime & Navigation',
};
/** A domain name short enough for cards and chips (≤ 26 chars). */
export function shortDomain(name: string | null | undefined): string {
  if (!name) return '';
  if (SHORT[name]) return SHORT[name]!;
  if (name.length <= 26) return name;
  const first = name.split(' & ')[0]!;
  return first.length <= 26 ? first : `${name.slice(0, 24).trimEnd()}…`;
}

