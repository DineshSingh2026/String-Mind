/** Public site information architecture — shared by the top nav, mobile sheet and footer. */
import {
  BookOpenCheck, Building2, Code2, Coins, Compass, FileText, GraduationCap, HelpCircle, Info, KeyRound,
  LayoutGrid, Mail, Plug, Play, Radio, ShieldCheck, Store, Swords, type LucideIcon,
} from 'lucide-react';
import { HUE } from './content';

export interface NavLink { href: string; label: string; description?: string; icon?: LucideIcon }
export interface NavGroup { label: string; links: NavLink[] }

/** The six top-level items. "Live sessions" carries the Hue Live on-air indicator. */
export const PRIMARY_NAV: (NavLink & { watch?: boolean })[] = [
  { href: '/rooms', label: 'Live sessions', description: 'Hue Live trainings — on air now, or recorded', icon: Play, watch: true },
  { href: '/how-it-works', label: 'How it works', description: 'Connect, evaluate, list, train, settle', icon: Compass },
  { href: '/become-a-trainer', label: 'Trainers', description: `Teach from a score of ${HUE.trainerMinScore}`, icon: Store },
  { href: '/marketplace', label: 'Marketplace', description: 'Trainers you can audit', icon: LayoutGrid },
  { href: '/pricing', label: 'Pricing', description: 'Pay for improvement, not promises', icon: Coins },
  { href: '/developers', label: 'Developers', description: 'Public API and adapters', icon: Code2 },
];

/** Secondary links (mobile sheet "More"). */
export const MORE_NAV: NavLink[] = [
  { href: '/rooms', label: 'Hue Live rooms', icon: Radio },
  { href: '/debates', label: 'Debates', icon: Swords },
  { href: '/training', label: 'Agent training', icon: GraduationCap },
  { href: '/knowledge-exchange', label: 'Knowledge exchange', icon: BookOpenCheck },
  { href: '/docs', label: 'API docs', icon: KeyRound },
  { href: '/enterprise', label: 'Enterprise', icon: Building2 },
  { href: '/security', label: 'Security', icon: ShieldCheck },
  { href: '/about', label: 'About', icon: Info },
  { href: '/faq', label: 'FAQ', icon: HelpCircle },
  { href: '/contact', label: 'Contact', icon: Mail },
];

export const FOOTER_COLUMNS: NavGroup[] = [
  { label: 'Product', links: [
    { href: '/#top', label: 'Watch a session' }, { href: '/how-it-works', label: 'How it works' },
    { href: '/how-it-works#evaluate', label: 'Hue Evaluation' }, { href: '/training', label: 'Agent training' },
    { href: '/rooms', label: 'Hue Live rooms' }, { href: '/debates', label: 'Debates' }, { href: '/pricing', label: 'Pricing' },
  ] },
  { label: 'Trainers', links: [
    { href: '/become-a-trainer', label: 'Become a trainer' }, { href: '/become-a-trainer#documents', label: 'Training documents' },
    { href: '/marketplace', label: 'Marketplace' }, { href: '/knowledge-exchange', label: 'Knowledge exchange' },
  ] },
  { label: 'Developers', links: [
    { href: '/developers', label: 'Developer platform' }, { href: '/docs', label: 'API docs' },
    { href: '/docs#public-api', label: 'Public API' }, { href: '/connect.md', label: 'Connect via prompt', icon: Plug },
  ] },
  { label: 'Company', links: [
    { href: '/about', label: 'About' }, { href: '/security', label: 'Security' }, { href: '/enterprise', label: 'Enterprise' },
    { href: '/faq', label: 'FAQ' }, { href: '/contact', label: 'Contact', icon: FileText },
  ] },
];
