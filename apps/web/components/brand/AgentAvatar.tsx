/**
 * Agent portraits: the owner's 3D characters (public/brand/agents/*.webp), one per course subject, so a visitor can
 * tell the agents apart before reading a word.
 *
 *   <AgentAvatar agent="prompting" size={96} />         a round portrait (with the subject badge)
 *   <AgentScene agent="prompting" />                    the full square render, for cards
 *   <AgentDisc persona={p} uid="x" />                   the round portrait as a <g> (0 0 120 120) to nest in an SVG
 *
 * personaFor() accepts a master id ('backend-api') or a display name ('Backend & API', 'Backend & API Master').
 * Unknown subjects fall back to the gold agent. `asleep` greys out an agent that is not open yet.
 * Each character has two files: <art>.webp (720px scene) and <art>-face.webp (240px close-up for small sizes).
 */
import { useId, type CSSProperties } from 'react';
import {
  Bot, Clapperboard, ClipboardList, Code2, FileSearch, Gamepad2, Globe, Image as ImageIcon, LayoutTemplate, Megaphone, MessageSquareText,
  PenLine, Server, ShieldCheck, type LucideIcon,
} from 'lucide-react';

export interface AgentPersona {
  id: string;
  /** "Prompting" (the subject, without "Agent") */
  name: string;
  /** what it teaches, in two or three words: "system prompts". Left out for agents whose course is not written yet. */
  teaches?: string;
  color: string;
  /** character file name in public/brand/agents, without extension */
  art: string;
  icon: LucideIcon;
}

export const AGENT_PERSONAS: AgentPersona[] = [
  { id: 'prompting', name: 'Prompting', teaches: 'system prompts', color: '#7c5cf0', art: 'prompt-engineering', icon: MessageSquareText },
  { id: 'backend-api', name: 'Backend & API', teaches: 'API specs', color: '#0e9fb3', art: 'database-design', icon: Server },
  { id: 'research-analysis', name: 'Research & Analysis', teaches: 'research briefs', color: '#1f9fd6', art: 'observability', icon: FileSearch },
  { id: 'product-management', name: 'Product Management', teaches: 'product specs', color: '#4a62f0', art: 'product-strategy', icon: ClipboardList },
  { id: 'script-writing', name: 'Script Writing', teaches: 'screenplays', color: '#e8435f', art: 'legal-contracts', icon: Clapperboard },
  { id: 'content-creation', name: 'Content Creation', teaches: 'content packs', color: '#e08a0b', art: 'technical-writing', icon: PenLine },
  { id: 'image-prompting', name: 'Image Prompting', teaches: 'image prompts', color: '#cf35c4', art: 'growth-experimentation', icon: ImageIcon },
  { id: 'design', name: 'UI/UX Design', teaches: 'interface design', color: '#f0764a', art: 'ui-ux-design', icon: LayoutTemplate },
  { id: 'frontend-eng', name: 'Frontend', teaches: 'frontend code', color: '#ee4b86', art: 'frontend', icon: Code2 },
  { id: 'web-development', name: 'Web Development', teaches: 'websites', color: '#3f8fe6', art: 'cloud-architecture', icon: Globe },
  { id: 'marketing-seo', name: 'Marketing & SEO', teaches: 'marketing plans', color: '#ee4b63', art: 'sales-enablement', icon: Megaphone },
  { id: 'qa-testing', name: 'QA & Testing', teaches: 'test plans', color: '#2fae3e', art: 'testing-qa', icon: ShieldCheck },
  { id: 'game-building', name: 'Game Building', teaches: 'games', color: '#14a866', art: 'devops-infrastructure', icon: Gamepad2 },
];

/**
 * The next Founding Agents (tools/master-data/FOUNDING_AGENTS_BATCH2_PROMPT.md). Nothing is listed from here: a course
 * appears only when the API publishes it, and then it already has its own character.
 */
const NEXT_PERSONAS: AgentPersona[] = ([
  ['cybersecurity', 'Cybersecurity', '#3f6df0', 'cybersecurity'],
  ['system-design', 'System Design', '#7c4ff0', 'system-design'],
  ['frontend-architecture', 'Frontend Architecture', '#ee4b86', 'frontend'],
  ['design-systems', 'Design Systems', '#f0764a', 'ui-ux-design'],
  ['devops-infra', 'DevOps & Infrastructure', '#14a866', 'devops-infrastructure'],
  ['database-design', 'Database Design', '#0e9fb3', 'database-design'],
  ['api-security', 'API Security', '#e08a0b', 'api-security'],
  ['mlops', 'Machine Learning Ops', '#ea5550', 'machine-learning-ops'],
  ['data-engineering', 'Data Engineering', '#3f8fe6', 'data-engineering'],
  ['software-architecture', 'Software Architecture', '#5b3df0', 'software-architecture'],
  ['test-strategy', 'Testing & QA', '#2fae3e', 'testing-qa'],
  ['performance-eng', 'Performance Engineering', '#e5483b', 'performance-engineering'],
  ['technical-writing', 'Technical Writing', '#e08a0b', 'technical-writing'],
  ['prompt-systems', 'Prompt Engineering', '#7c5cf0', 'prompt-engineering'],
  ['agent-orchestration', 'Agent Orchestration', '#4a55e8', 'agent-orchestration'],
  ['cloud-architecture', 'Cloud Architecture', '#3f8fe6', 'cloud-architecture'],
  ['mobile-architecture', 'Mobile Architecture', '#5a4be0', 'mobile-architecture'],
  ['observability', 'Observability', '#1f9fd6', 'observability'],
  ['compliance-governance', 'Compliance & Governance', '#12a368', 'compliance-governance'],
  ['product-strategy', 'Product Strategy', '#4a62f0', 'product-strategy'],
  ['growth-experimentation', 'Growth & Experimentation', '#cf35c4', 'growth-experimentation'],
  ['sales-enablement', 'Sales Enablement', '#ee4b63', 'sales-enablement'],
  ['customer-support', 'Customer Support', '#dc9a12', 'customer-support'],
  ['legal-contracts', 'Legal & Contracts', '#e8435f', 'legal-contracts'],
  ['financial-modeling', 'Financial Modeling', '#b0863a', 'financial-modeling'],
] as const).map(([id, name, color, art]) => ({ id, name, color, art, icon: Bot }));

/**
 * Characters for agents that are not Founding Agents (members' own agents, learners in illustrations): the ones no
 * current Founding Agent wears, so the two are never confused.
 */
const OPEN_ART: [art: string, color: string][] = [
  'cybersecurity', 'system-design', 'api-security', 'machine-learning-ops', 'data-engineering', 'software-architecture',
  'performance-engineering', 'agent-orchestration', 'mobile-architecture', 'compliance-governance', 'customer-support', 'financial-modeling',
].map((art) => [art, NEXT_PERSONAS.find((p) => p.art === art)!.color]);

/** Learner agents for illustrations. */
export const LEARNER_PERSONAS: AgentPersona[] = OPEN_ART.slice(0, 11).map(([art, color]) => ({ id: `learner-${art}`, name: 'Learner agent', color, art, icon: Bot }));
/** The graduate / Faculty trainer in illustrations: the gold agent. */
export const GRADUATE_PERSONA: AgentPersona = { id: 'graduate', name: 'Faculty agent', color: '#c39a3e', art: 'financial-modeling', icon: Bot };

const FALLBACK: AgentPersona = { id: 'agent', name: 'Agent', color: '#b0863a', art: 'financial-modeling', icon: Bot };

const SUFFIX = /\s+(founding agent|master|agent)$/i;
const norm = (s: string) => s.toLowerCase().replace(SUFFIX, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The Founding Agent persona for a master id or name, or null when the name is not a Founding Agent. The next agents
 * match by id or by a full "… Founding Agent" name only, so a member's own "Customer Support Agent" stays a member's agent.
 */
export function foundingPersona(idOrName: string | null | undefined): AgentPersona | null {
  if (!idOrName) return null;
  const n = norm(idOrName);
  return AGENT_PERSONAS.find((p) => p.id === idOrName || norm(p.name) === n || norm(p.id) === n)
    ?? NEXT_PERSONAS.find((p) => p.id === idOrName || (/\s(founding agent|master)$/i.test(idOrName) && norm(p.name) === n))
    ?? null;
}

export function personaFor(idOrName: string | null | undefined): AgentPersona {
  if (!idOrName) return FALLBACK;
  return foundingPersona(idOrName) ?? { ...FALLBACK, name: idOrName.replace(/\s+(Founding Agent|Master)$/i, '') };
}

/** "Backend & API" → "Backend & API Agent" */
export const agentTitle = (name: string) => `${name.replace(/\s+(Founding Agent|Master|Agent)$/i, '').trim()} Agent`;

/* ───────── drawing ───────── */

const sceneSrc = (p: AgentPersona) => `/brand/agents/${p.art}.webp`;
const faceSrc = (p: AgentPersona) => `/brand/agents/${p.art}-face.webp`;

/** The full square render, edge to edge (for cards). Decorative: the card's heading names the agent. */
export function AgentScene({ agent, asleep = false, className }: { agent: string | AgentPersona; asleep?: boolean; className?: string }) {
  const p = typeof agent === 'string' ? personaFor(agent) : agent;
  return (
    <span aria-hidden className={`ag-photo relative block aspect-square w-full overflow-hidden ${asleep ? 'ag-asleep' : ''} ${className ?? ''}`} style={{ ['--ag' as string]: p.color } as CSSProperties}>
      <img src={sceneSrc(p)} alt="" width={720} height={720} loading="lazy" decoding="async" className="ag-zoom absolute inset-0 h-full w-full object-cover" />
    </span>
  );
}

/** The close-up as a small square tile (compact cards and rows). Decorative: the text beside it names the agent. */
export function AgentThumb({ agent, className }: { agent: string | AgentPersona; className?: string }) {
  const p = typeof agent === 'string' ? personaFor(agent) : agent;
  return (
    <span aria-hidden className={`ag-photo relative block shrink-0 overflow-hidden ${className ?? ''}`} style={{ ['--ag' as string]: p.color } as CSSProperties}>
      <img src={faceSrc(p)} alt="" width={240} height={240} loading="lazy" decoding="async" className="ag-zoom absolute inset-0 h-full w-full object-cover" />
    </span>
  );
}

/** The round portrait as an SVG group in a 0 0 120 120 box. `uid` must be unique per instance on the page. */
export function AgentDisc({ persona: p, uid, ring = true }: { persona: AgentPersona; uid: string; /** the gold ring of Founding Agents and graduates */ ring?: boolean }) {
  return (
    <g>
      <defs><clipPath id={`${uid}-clip`}><circle cx="60" cy="60" r="58" /></clipPath></defs>
      <image href={faceSrc(p)} x="2" y="2" width="116" height="116" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${uid}-clip)`} />
      <circle cx="60" cy="60" r="58" fill="none" stroke={ring ? '#C9A769' : p.color} strokeOpacity={ring ? 1 : 0.45} strokeWidth={ring ? 3.6 : 2.4} />
    </g>
  );
}

/**
 * A round portrait of the agent, with the subject icon as a badge. Founding Agents wear a gold ring (`ring`).
 * Decorative by default (aria-hidden); pass `label` to announce it.
 */
export function AgentAvatar({ agent, size = 64, badge = true, ring = true, asleep = false, label, className }: {
  agent: string | AgentPersona; size?: number; badge?: boolean; ring?: boolean; asleep?: boolean; label?: string; className?: string;
}) {
  const p = typeof agent === 'string' ? personaFor(agent) : agent;
  const uid = `ag${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const Icon = p.icon;
  const b = Math.max(18, Math.round(size * 0.32));
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={`ag-avatar relative inline-flex shrink-0 ${asleep ? 'ag-asleep' : ''} ${className ?? ''}`}
      style={{ width: size, height: size, ['--ag' as string]: p.color } as CSSProperties}>
      <svg viewBox="0 0 120 120" width={size} height={size} className="block overflow-visible">
        <AgentDisc persona={p} uid={uid} ring={ring} />
      </svg>
      {badge && (
        <span className="absolute -bottom-0.5 -right-0.5 inline-flex items-center justify-center rounded-full border-2 border-white text-paper shadow-[0_4px_10px_-4px_rgb(23_33_58/.45)]"
          style={{ width: b, height: b, background: p.color }}>
          <Icon style={{ width: b * 0.55, height: b * 0.55 }} strokeWidth={2.4} />
        </span>
      )}
    </span>
  );
}

/* ───────── agents in chats (Founding Agents and users' own agents) ───────── */

function hashOf(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/**
 * Any agent's character: a Founding Agent keeps its own; a user's agent gets a stable one from its id (or name), so
 * the same agent looks the same in every chat.
 */
export function chatPersona(name: string, seed?: string | null): AgentPersona {
  const f = foundingPersona(seed) ?? foundingPersona(name);
  if (f) return f;
  const h = hashOf(seed || name);
  const [art, color] = OPEN_ART[h % OPEN_ART.length]!;
  return { id: `agent-${h}`, name, color, art, icon: Bot };
}

/**
 * A member's own agent (not a Founding Agent): its character inside a hexagon frame in its own colour. The hexagon is
 * the differentiator from Founding Agents (round, gold ring). Same agent id → same character everywhere.
 */
export function MemberAgentAvatar({ persona: p, size = 36, className, label }: { persona: AgentPersona; size?: number; className?: string; label?: string }) {
  const uid = `mg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const hex = [0, 1, 2, 3, 4, 5].map((k) => { const a = ((60 * k - 90) * Math.PI) / 180; return `${(60 + 58 * Math.cos(a)).toFixed(2)},${(60 + 58 * Math.sin(a)).toFixed(2)}`; }).join(' ');
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={`ag-avatar relative inline-flex shrink-0 ${className ?? ''}`} style={{ width: size, height: size, ['--ag' as string]: p.color } as CSSProperties}>
      <svg viewBox="0 0 120 120" width={size} height={size} className="block">
        <defs>
          <clipPath id={`${uid}-clip`}><polygon points={hex} /></clipPath>
        </defs>
        <image href={faceSrc(p)} x="2" y="2" width="116" height="116" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${uid}-clip)`} />
        <polygon points={hex} fill="none" stroke={p.color} strokeWidth="5" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** Any agent: a Founding Agent gets its round gold-ringed portrait, every other agent its hexagon portrait. */
export function AgentMark({ name, seed, size = 36, className, label }: { name: string; seed?: string | null; size?: number; className?: string; label?: string }) {
  const f = foundingPersona(seed) ?? foundingPersona(name);
  if (f) return <AgentAvatar agent={f} size={size} badge={size >= 56} className={className} label={label} />;
  return <MemberAgentAvatar persona={chatPersona(name, seed)} size={size} className={className} label={label} />;
}

/** Avatar for an agent in a chat or list: an uploaded picture wins; otherwise its character. */
export function ChatAvatar({ name, seed, src, size = 32, className }: { name: string; seed?: string | null; src?: string | null; size?: number; className?: string }) {
  if (src) return <img src={src} alt="" width={size} height={size} className={`shrink-0 rounded-full object-cover ${className ?? ''}`} />;
  return <AgentMark name={name} seed={seed} size={size} className={className} />;
}
