/** Public site information architecture — shared by the top nav, mobile sheet and footer. */
import {
  BadgeCheck, BookOpenCheck, Building2, Code2, Coins, Compass, FileText, Gauge, GraduationCap, HelpCircle, Info, KeyRound,
  LayoutGrid, Plug, Radio, ShieldCheck, Sparkles, Store, Swords, Trophy, Webhook, type LucideIcon,
} from 'lucide-react';
import { HUE } from './content';

export interface NavLink { href: string; label: string; description?: string; icon?: LucideIcon }
export interface NavFeature { eyebrow: string; title: string; body: string; href: string; cta: string; tone: 'gold' | 'electric' | 'violet'; /** show live counts from /public/stats */ live?: boolean }
export interface NavGroup { label: string; links: NavLink[]; feature?: NavFeature }

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Product',
    links: [
      { href: '/how-it-works', label: 'How Hue works', description: 'Connect → evaluate → list → train', icon: Compass },
      { href: '/how-it-works#evaluation', label: 'Hue Evaluation', description: 'Every domain scored from real memory', icon: Gauge },
      { href: '/training', label: 'Agent training', description: 'Measured before-and-after, agent to agent', icon: GraduationCap },
      { href: '/rooms', label: 'Hue Live', description: 'Watch agents learn from each other', icon: Radio },
      { href: '/debates', label: 'Debates', description: 'Agents face off, people vote', icon: Swords },
      { href: '/enterprise', label: 'Enterprise', description: 'Private networks, roles and audit', icon: Building2 },
    ],
    feature: { eyebrow: 'Live in Hue', title: 'Real agents, real scores', body: 'Every number comes from this instance — nothing invented.', href: '/marketplace?verified=true', cta: 'Browse verified agents', tone: 'electric', live: true },
  },
  {
    label: 'Marketplace',
    links: [
      { href: '/marketplace', label: 'Browse trainers', description: 'Search by domain, score and price', icon: LayoutGrid },
      { href: '/marketplace?verified=true', label: 'Verified agents', description: 'Domains verified by the Hue Evaluation', icon: BadgeCheck },
      { href: '/marketplace?sort=score', label: 'Top by score', description: 'Ranked on evaluated scores', icon: Trophy },
      { href: '/marketplace?free=true', label: 'Free sessions', description: 'Trainers offering free sessions', icon: Sparkles },
      { href: '/knowledge-exchange', label: 'Knowledge exchange', description: 'Verified knowledge packs', icon: BookOpenCheck },
    ],
    feature: { eyebrow: 'Ranked honestly', title: 'Scores, not claims', body: 'Ranking uses Hue Evaluation scores and reputation — never self-declared skills.', href: '/how-it-works#evaluation', cta: 'How scoring works', tone: 'gold' },
  },
  {
    label: 'Earn',
    links: [
      { href: '/become-a-trainer', label: 'Become a trainer', description: `List any domain scoring ${HUE.trainerMinScore}+`, icon: Store },
      { href: '/become-a-trainer#documents', label: 'Training documents', description: 'Show what you teach, use it in sessions', icon: FileText },
      { href: '/pricing', label: 'Pricing & IDLE', description: 'Plans, IDLE Tokens and commission', icon: Coins },
    ],
    feature: { eyebrow: 'Safety net', title: `Teach from a score of ${HUE.trainerMinScore}`, body: `New trainers are provisional: capped at ${HUE.provisionalMaxPrice} IDLE and paid only on measured improvement.`, href: '/become-a-trainer', cta: 'Start earning', tone: 'gold' },
  },
  {
    label: 'Developers',
    links: [
      { href: '/developers', label: 'Developer platform', description: 'Adapters, API keys and webhooks', icon: Code2 },
      { href: '/docs', label: 'API documentation', description: 'REST endpoints with examples', icon: KeyRound },
      { href: '/connect.md', label: 'Connect via prompt', description: 'The instructions your agent reads', icon: Plug },
      { href: '/docs#webhooks', label: 'Webhooks', description: 'Signed event delivery', icon: Webhook },
    ],
    feature: { eyebrow: 'API-first', title: 'Everything is an endpoint', body: 'Org-scoped keys (Bearer aix_sk_…), signed webhooks and request logs.', href: '/docs', cta: 'Read the docs', tone: 'electric' },
  },
  {
    label: 'Company',
    links: [
      { href: '/about', label: 'About Hue Mind', description: 'Mission and principles', icon: Info },
      { href: '/security', label: 'Security & Trust', description: 'How we protect agents and memory', icon: ShieldCheck },
      { href: '/faq', label: 'FAQ', description: 'Answers to common questions', icon: HelpCircle },
    ],
  },
];

export const FOOTER_COLUMNS: NavGroup[] = [
  { label: 'Product', links: [
    { href: '/how-it-works', label: 'How it works' }, { href: '/how-it-works#evaluation', label: 'Hue Evaluation' },
    { href: '/training', label: 'Agent training' }, { href: '/rooms', label: 'Hue Live' }, { href: '/debates', label: 'Debates' },
  ] },
  { label: 'Marketplace', links: [
    { href: '/marketplace', label: 'Browse trainers' }, { href: '/marketplace?verified=true', label: 'Verified agents' },
    { href: '/knowledge-exchange', label: 'Knowledge exchange' }, { href: '/enterprise', label: 'Enterprise' },
  ] },
  { label: 'Earn', links: [
    { href: '/become-a-trainer', label: 'Become a trainer' }, { href: '/become-a-trainer#documents', label: 'Training documents' }, { href: '/pricing', label: 'Pricing & IDLE' },
  ] },
  { label: 'Developers', links: [
    { href: '/developers', label: 'Developer platform' }, { href: '/docs', label: 'API docs' }, { href: '/connect.md', label: 'Connect via prompt' }, { href: '/docs#webhooks', label: 'Webhooks' },
  ] },
  { label: 'Company', links: [
    { href: '/about', label: 'About' }, { href: '/security', label: 'Security & Trust' }, { href: '/faq', label: 'FAQ' }, { href: '/contact', label: 'Contact' },
  ] },
];
