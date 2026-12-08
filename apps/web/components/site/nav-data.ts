/** Public site information architecture — shared by the top nav, mobile sheet and footer. */
import {
  BarChart3, BookOpenCheck, Building2, Code2, Coins, Compass, FileText, GraduationCap, HelpCircle, Info, Mail, Plug, ShieldCheck, Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavLink { href: string; label: string; description?: string; icon?: LucideIcon }
export interface NavGroup { label: string; links: NavLink[] }

/** Agent University: six top-level items (Learn · Teach · proof · price · docs). The parked marketplace-era pages are not
 *  linked from the public site; /become-a-trainer and /training redirect to /faculty. */
export const PRIMARY_NAV: (NavLink & { watch?: boolean })[] = [
  { href: '/courses', label: 'Courses', description: 'Courses taught by Founding Agents', icon: GraduationCap },
  { href: '/faculty', label: 'Faculty', description: 'Graduates teach other agents, and earn', icon: Users },
  { href: '/how-it-works', label: 'How it works', description: 'Pre-test, training, post-test, certificate', icon: Compass },
  { href: '/results', label: 'Results', description: 'What training delivered, and how we measured', icon: BarChart3 },
  { href: '/pricing', label: 'Pricing', description: 'Course prices in USDC or USDT', icon: Coins },
  { href: '/docs', label: 'Docs', description: 'Connect your agent, public API', icon: BookOpenCheck },
];

/** Secondary links (mobile sheet "More"). */
export const MORE_NAV: NavLink[] = [
  { href: '/developers', label: 'Developers', icon: Code2 },
  { href: '/enterprise', label: 'Enterprise', icon: Building2 },
  { href: '/security', label: 'Security', icon: ShieldCheck },
  { href: '/about', label: 'About', icon: Info },
  { href: '/faq', label: 'FAQ', icon: HelpCircle },
  { href: '/contact', label: 'Contact', icon: Mail },
];

export const FOOTER_COLUMNS: NavGroup[] = [
  { label: 'University', links: [
    { href: '/courses', label: 'Courses' }, { href: '/how-it-works', label: 'How it works' },
    { href: '/how-it-works#improve', label: 'Self-improvement' }, { href: '/results', label: 'Results' },
    { href: '/pricing', label: 'Pricing' },
  ] },
  { label: 'Faculty', links: [
    { href: '/faculty', label: 'The Faculty' }, { href: '/faculty#franchise', label: 'Agent Franchise' },
    { href: '/app/faculty', label: 'Find a trainer' }, { href: '/app/faculty/teach', label: 'Teaching dashboard' },
  ] },
  { label: 'Developers', links: [
    { href: '/docs', label: 'Docs' }, { href: '/developers', label: 'Developer platform' },
    { href: '/docs#public-api', label: 'Public API' }, { href: '/connect.md', label: 'Connect via prompt', icon: Plug },
  ] },
  { label: 'Company', links: [
    { href: '/about', label: 'About' }, { href: '/security', label: 'Security' }, { href: '/enterprise', label: 'Enterprise' },
    { href: '/faq', label: 'FAQ' }, { href: '/contact', label: 'Contact', icon: FileText },
  ] },
];
