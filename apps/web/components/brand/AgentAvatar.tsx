/**
 * Founding Agent avatars: one friendly robot per course subject, each with its own colour, face and accessory, so a
 * visitor can tell the agents apart before reading a word. Pure SVG (sharp at every size, server-safe).
 *
 *   <AgentAvatar agent="prompting" size={96} />         a portrait (with the subject badge)
 *   <AgentFace persona={p} uid="x" />                   the raw <g> (0 0 120 120) to nest inside a larger SVG scene
 *
 * personaFor() accepts a master id ('backend-api') or a display name ('Backend & API', 'Backend & API Master').
 * Unknown subjects fall back to a neutral gold agent. `asleep` renders a "not open yet" agent (closed eyes, greyed).
 */
import { useId, type CSSProperties } from 'react';
import {
  Bot, Clapperboard, ClipboardList, Code2, FileSearch, Gamepad2, Globe, Image as ImageIcon, LayoutTemplate, Megaphone, MessageSquareText,
  PenLine, Server, ShieldCheck, type LucideIcon,
} from 'lucide-react';

type Face = 'happy' | 'dot' | 'square' | 'wink' | 'star' | 'heart' | 'focus' | 'sleep';
type Gear = 'bubble' | 'cog' | 'glasses' | 'headset' | 'quill' | 'sparkles' | 'beret' | 'cap' | 'pencil' | 'code' | 'globe' | 'megaphone' | 'shield' | 'joystick' | 'none';

export interface AgentPersona {
  id: string;
  /** "Prompting" (the subject, without "Agent") */
  name: string;
  /** what it teaches, in two or three words: "system prompts" */
  teaches: string;
  color: string;
  /** light tint for the eyes on the dark visor */
  eye: string;
  face: Face;
  gear: Gear;
  icon: LucideIcon;
}

export const AGENT_PERSONAS: AgentPersona[] = [
  { id: 'prompting', name: 'Prompting', teaches: 'system prompts', color: '#7c5cf0', eye: '#d8ccff', face: 'happy', gear: 'bubble', icon: MessageSquareText },
  { id: 'backend-api', name: 'Backend & API', teaches: 'API specs', color: '#0e9fb3', eye: '#8ff3ff', face: 'square', gear: 'cog', icon: Server },
  { id: 'research-analysis', name: 'Research & Analysis', teaches: 'research briefs', color: '#3b78f0', eye: '#c3dafe', face: 'dot', gear: 'glasses', icon: FileSearch },
  { id: 'product-management', name: 'Product Management', teaches: 'product specs', color: '#e08a0b', eye: '#ffe0a3', face: 'wink', gear: 'headset', icon: ClipboardList },
  { id: 'script-writing', name: 'Script Writing', teaches: 'screenplays', color: '#e8435f', eye: '#ffc6d0', face: 'focus', gear: 'quill', icon: Clapperboard },
  { id: 'content-creation', name: 'Content Creation', teaches: 'content packs', color: '#12a678', eye: '#b4f3d8', face: 'star', gear: 'sparkles', icon: PenLine },
  { id: 'image-prompting', name: 'Image Prompting', teaches: 'image prompts', color: '#e0458f', eye: '#ffc9e3', face: 'heart', gear: 'beret', icon: ImageIcon },
  { id: 'design', name: 'UI/UX Design', teaches: 'interface design', color: '#9b6bff', eye: '#e2d6ff', face: 'happy', gear: 'pencil', icon: LayoutTemplate },
  { id: 'frontend-eng', name: 'Frontend', teaches: 'frontend code', color: '#4c8dff', eye: '#cfe0ff', face: 'square', gear: 'code', icon: Code2 },
  { id: 'web-development', name: 'Web Development', teaches: 'websites', color: '#2ec4d6', eye: '#c4f6fb', face: 'dot', gear: 'globe', icon: Globe },
  { id: 'marketing-seo', name: 'Marketing & SEO', teaches: 'marketing plans', color: '#ff6b6b', eye: '#ffd2d2', face: 'wink', gear: 'megaphone', icon: Megaphone },
  { id: 'qa-testing', name: 'QA & Testing', teaches: 'test plans', color: '#4bbf86', eye: '#c9f5dd', face: 'focus', gear: 'shield', icon: ShieldCheck },
  { id: 'game-building', name: 'Game Building', teaches: 'games', color: '#f08a24', eye: '#ffe0bf', face: 'star', gear: 'joystick', icon: Gamepad2 },
];

const FALLBACK: AgentPersona = { id: 'agent', name: 'Agent', teaches: 'its subject', color: '#b0863a', eye: '#ffe9bf', face: 'happy', gear: 'none', icon: Bot };

const norm = (s: string) => s.toLowerCase().replace(/\s+(founding agent|master|agent)$/i, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function personaFor(idOrName: string | null | undefined): AgentPersona {
  if (!idOrName) return FALLBACK;
  const byId = AGENT_PERSONAS.find((p) => p.id === idOrName);
  if (byId) return byId;
  const n = norm(idOrName);
  return AGENT_PERSONAS.find((p) => norm(p.name) === n || norm(p.id) === n) ?? { ...FALLBACK, name: idOrName.replace(/\s+(Founding Agent|Master)$/i, '') };
}

/** "Backend & API" → "Backend & API Agent" */
export const agentTitle = (name: string) => `${name.replace(/\s+(Founding Agent|Master|Agent)$/i, '').trim()} Agent`;

/* ───────── drawing ───────── */

const EYES: [number, number][] = [[49, 64], [71, 64]];

function Eyes({ face, color }: { face: Face; color: string }) {
  const stroke = { fill: 'none', stroke: color, strokeWidth: 4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (face) {
    case 'happy': return <>{EYES.map(([x, y]) => <path key={x} d={`M${x - 6} ${y + 2} Q${x} ${y - 7} ${x + 6} ${y + 2}`} {...stroke} />)}</>;
    case 'square': return <>{EYES.map(([x, y]) => <rect key={x} x={x - 4.5} y={y - 5} width="9" height="9" rx="1.5" fill={color} />)}</>;
    case 'wink': return <><ellipse cx={49} cy={64} rx="4.6" ry="5.6" fill={color} /><path d="M65 65 Q71 60 77 65" {...stroke} /></>;
    case 'star': return <>{EYES.map(([x, y]) => <path key={x} fill={color} d={`M${x} ${y - 7} L${x + 2.1} ${y - 2.1} L${x + 7} ${y} L${x + 2.1} ${y + 2.1} L${x} ${y + 7} L${x - 2.1} ${y + 2.1} L${x - 7} ${y} L${x - 2.1} ${y - 2.1} Z`} />)}</>;
    case 'heart': return <>{EYES.map(([x, y]) => <path key={x} fill={color} d={`M${x} ${y + 6} C${x - 9} ${y} ${x - 6} ${y - 7} ${x} ${y - 3} C${x + 6} ${y - 7} ${x + 9} ${y} ${x} ${y + 6} Z`} />)}</>;
    case 'focus': return <>{EYES.map(([x, y]) => <g key={x}><ellipse cx={x} cy={y + 1} rx="5" ry="5" fill={color} /><rect x={x - 7} y={y - 7} width="14" height="5.5" fill="#101a35" /></g>)}</>;
    case 'sleep': return <>{EYES.map(([x, y]) => <path key={x} d={`M${x - 6} ${y} Q${x} ${y + 5} ${x + 6} ${y}`} {...stroke} strokeWidth={3.2} />)}</>;
    default: return <>{EYES.map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="4.6" ry="5.6" fill={color} />)}</>;
  }
}

function Accessory({ gear, color, uid }: { gear: Gear; color: string; uid: string }) {
  switch (gear) {
    case 'bubble': return (
      <g>
        <path d="M84 6 h26 a8 8 0 0 1 8 8 v10 a8 8 0 0 1 -8 8 h-14 l-7 6 v-6 h-5 a8 8 0 0 1 -8 -8 v-10 a8 8 0 0 1 8 -8 Z" fill="#fff" stroke={color} strokeWidth="2.2" />
        {[90, 97, 104].map((x) => <circle key={x} cx={x} cy="19" r="2.3" fill={color} />)}
      </g>
    );
    case 'cog': return (
      <g transform="translate(60 18)">
        {Array.from({ length: 8 }, (_, i) => <rect key={i} x="-2.6" y="-11" width="5.2" height="6" rx="1.2" fill={color} transform={`rotate(${i * 45})`} />)}
        <circle r="8" fill={color} /><circle r="3.4" fill="#fff" />
      </g>
    );
    case 'glasses': return (
      <g fill="rgb(255 255 255 / .1)" stroke="#d2a64f" strokeWidth="2.6">
        <circle cx="49" cy="64" r="10.5" /><circle cx="71" cy="64" r="10.5" /><path d="M59.5 63 Q60 60.5 60.5 63" fill="none" />
        <path d="M38.5 62 L30 59" fill="none" /><path d="M81.5 62 L90 59" fill="none" />
      </g>
    );
    case 'headset': return (
      <g fill="none" strokeLinecap="round">
        <path d="M20 66 Q18 26 60 25 Q102 26 100 66" stroke="#1b2747" strokeWidth="5" />
        <path d="M101 76 Q102 94 80 94" stroke="#1b2747" strokeWidth="3.4" />
        <circle cx="78" cy="94" r="4.2" fill={color} stroke="none" />
      </g>
    );
    case 'quill': return (
      <g>
        <path d="M93 44 C 98 26, 108 14, 116 6 C 116 20, 108 34, 96 46 Z" fill="#fff" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <path d="M94 46 L112 12" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      </g>
    );
    case 'sparkles': return (
      <g fill={color}>
        <path d="M100 10 l2.6 7 7 2.6 -7 2.6 -2.6 7 -2.6 -7 -7 -2.6 7 -2.6Z" />
        <path d="M16 22 l1.8 4.6 4.6 1.8 -4.6 1.8 -1.8 4.6 -1.8 -4.6 -4.6 -1.8 4.6 -1.8Z" opacity=".75" />
        <path d="M108 40 l1.3 3.2 3.2 1.3 -3.2 1.3 -1.3 3.2 -1.3 -3.2 -3.2 -1.3 3.2 -1.3Z" opacity=".6" />
      </g>
    );
    case 'beret': return (
      <g transform="rotate(-10 58 34)">
        <ellipse cx="58" cy="36" rx="33" ry="11" fill={color} />
        <ellipse cx="58" cy="33" rx="27" ry="9" fill={color} />
        <path d="M58 24 q1 -6 5 -7" stroke={color} strokeWidth="3" strokeLinecap="round" fill="none" />
        <ellipse cx="48" cy="31" rx="10" ry="3" fill="#fff" opacity=".22" />
      </g>
    );
    case 'cap': return (
      <g>
        <path d="M60 14 L100 28 L60 42 L20 28 Z" fill="#17213f" />
        <path d="M38 34 v9 q22 9 44 0 v-9 L60 42 Z" fill="#26325a" />
        <path d="M96 30 v18" stroke="#d2a64f" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="96" cy="50" r="3.4" fill="#d2a64f" />
      </g>
    );
    case 'pencil': return (
      <g transform="rotate(35 104 30)">
        <rect x="99" y="8" width="10" height="36" rx="2" fill={color} />
        <rect x="99" y="8" width="10" height="6" rx="2" fill="#f4b9c9" />
        <path d="M99 44 L104 54 L109 44 Z" fill="#f3dcb1" /><path d="M102.6 51 L104 54 L105.4 51 Z" fill="#1b2747" />
      </g>
    );
    case 'code': return (
      <g>
        <rect x="80" y="6" width="36" height="24" rx="8" fill="#fff" stroke={color} strokeWidth="2.2" />
        <path d="M92 13 l-5 5 5 5 M104 13 l5 5 -5 5" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    );
    case 'globe': return (
      <g transform="translate(60 17)" fill="none" stroke={color} strokeWidth="2">
        <circle r="9" fill="#fff" /><ellipse rx="4" ry="9" /><path d="M-9 0 H9" />
      </g>
    );
    case 'megaphone': return (
      <g transform="rotate(-18 100 24)">
        <path d="M88 20 L108 10 V38 L88 28 Z" fill={color} />
        <rect x="82" y="19" width="7" height="10" rx="2" fill="#1b2747" />
        <path d="M112 16 q5 8 0 16" stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </g>
    );
    case 'shield': return (
      <g transform="translate(60 18)">
        <path d="M0 -11 L10 -7 V1 C10 7 5 10 0 12 C-5 10 -10 7 -10 1 V-7 Z" fill={color} />
        <path d="M-4 0 l3 3 5 -6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    );
    case 'joystick': return (
      <g>
        <rect x="84" y="20" width="28" height="12" rx="6" fill="#1b2747" />
        <path d="M98 20 V10" stroke="#1b2747" strokeWidth="3" strokeLinecap="round" /><circle cx="98" cy="9" r="5" fill={color} />
      </g>
    );
    default: return <defs id={`${uid}-none`} />;
  }
}

/** The robot as an SVG group in a 0 0 120 120 box. `uid` must be unique per instance on the page. */
export function AgentFace({ persona, uid, asleep = false, blinkDelay = 0 }: { persona: AgentPersona; uid: string; asleep?: boolean; blinkDelay?: number }) {
  const g = (n: string) => `${uid}-${n}`;
  const c = persona.color;
  const hat = persona.gear === 'beret' || persona.gear === 'cap' || persona.gear === 'headset';
  const top = persona.gear === 'cog' || persona.gear === 'globe' || persona.gear === 'shield';
  const blush = persona.face === 'heart' || persona.face === 'happy' || persona.face === 'wink';
  return (
    <g>
      <defs>
        <linearGradient id={g('shell')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset=".6" stopColor="#f1f4f9" /><stop offset="1" stopColor="#d3dbe8" />
        </linearGradient>
        <linearGradient id={g('visor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f2c55" /><stop offset="1" stopColor="#080e20" />
        </linearGradient>
      </defs>
      {/* shoulders in the agent's colour */}
      <path d="M22 122 Q22 100 60 99 Q98 100 98 122 Z" fill={c} />
      <path d="M44 101 L60 112 L76 101" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2.4" strokeLinejoin="round" />
      {/* antenna */}
      {!hat && !top && <><path d="M60 37 V24" stroke="#c4cedd" strokeWidth="3" strokeLinecap="round" /><circle cx="60" cy="21" r="5" fill={c} /></>}
      {top && <path d="M60 37 V28" stroke="#c4cedd" strokeWidth="3" strokeLinecap="round" />}
      {/* ear pods */}
      <rect x="15" y="54" width="12" height="24" rx="6" fill={c} />
      <rect x="93" y="54" width="12" height="24" rx="6" fill={c} />
      {/* head */}
      <rect x="23" y="35" width="74" height="64" rx="28" fill={`url(#${g('shell')})`} stroke="#c4cedd" strokeWidth="1.4" />
      <path d="M38 43 Q52 38 68 39" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity=".95" />
      {/* visor */}
      <rect x="31" y="47" width="58" height="36" rx="17" fill={`url(#${g('visor')})`} />
      <path d="M38 54 Q46 50 56 50" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".16" />
      <g className={asleep ? undefined : 'rb-blink'} style={blinkDelay ? ({ animationDelay: `${blinkDelay}s` } as CSSProperties) : undefined}>
        <Eyes face={asleep ? 'sleep' : persona.face} color={persona.eye} />
      </g>
      <path d={asleep ? 'M56 76 H64' : 'M54 75 Q60 79.5 66 75'} fill="none" stroke={persona.eye} strokeWidth="2.6" strokeLinecap="round" />
      {blush && !asleep && <><ellipse cx="35" cy="90" rx="4.5" ry="2.6" fill="#ff8fab" opacity=".45" /><ellipse cx="85" cy="90" rx="4.5" ry="2.6" fill="#ff8fab" opacity=".45" /></>}
      <Accessory gear={persona.gear} color={c} uid={uid} />
      {asleep && <text x="92" y="30" fontSize="15" fontWeight="700" fill="#8a94a8" fontFamily="system-ui, sans-serif">z</text>}
    </g>
  );
}

/** The robot on a round tinted disc, as an SVG group in a 0 0 120 120 box (accessories may rise above the disc). */
export function AgentDisc({ persona: p, uid, asleep, blinkDelay, fill }: { persona: AgentPersona; uid: string; asleep?: boolean; blinkDelay?: number; /** solid disc colour instead of the soft tint */ fill?: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}-bg`} cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor={p.color} stopOpacity=".26" />
        </radialGradient>
        <clipPath id={`${uid}-clip`}><circle cx="60" cy="60" r="58" /><rect x="-30" y="-30" width="180" height="90" /></clipPath>
      </defs>
      <circle cx="60" cy="60" r="58" fill={fill ?? `url(#${uid}-bg)`} stroke={p.color} strokeOpacity=".3" strokeWidth="2" />
      {/* Founding Agents wear a gold ring; members' own agents use the hexagon frame (MemberAgentAvatar) */}
      <circle cx="60" cy="60" r="58.5" fill="none" stroke="#C9A769" strokeWidth="3.2" />
      <g clipPath={`url(#${uid}-clip)`}><g transform="translate(9 12) scale(.85)"><AgentFace persona={p} uid={uid} asleep={asleep} blinkDelay={blinkDelay} /></g></g>
    </g>
  );
}

/**
 * A round portrait of the agent on a soft tint of its colour, with the subject icon as a badge.
 * Decorative by default (aria-hidden); pass `label` to announce it.
 */
export function AgentAvatar({ agent, size = 64, badge = true, ring = true, asleep = false, blinkDelay, label, className }: {
  agent: string | AgentPersona; size?: number; badge?: boolean; ring?: boolean; asleep?: boolean; blinkDelay?: number; label?: string; className?: string;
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
        {ring ? <AgentDisc persona={p} uid={uid} asleep={asleep} blinkDelay={blinkDelay} /> : <AgentFace persona={p} uid={uid} asleep={asleep} blinkDelay={blinkDelay} />}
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

const LEARNER_FACES: Face[] = ['happy', 'dot', 'square', 'wink', 'star', 'focus'];

function hashOf(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** The Founding Agent persona for a master id or name, or null when the name is not a Founding Agent. */
export function foundingPersona(idOrName: string | null | undefined): AgentPersona | null {
  if (!idOrName) return null;
  const n = norm(idOrName);
  return AGENT_PERSONAS.find((p) => p.id === idOrName || norm(p.name) === n || norm(p.id) === n) ?? null;
}

/**
 * Any agent's robot: a Founding Agent keeps its own persona; a user's agent gets a stable colour and face from its
 * id (or name), with no subject gear, so the same agent looks the same in every chat.
 */
export function chatPersona(name: string, seed?: string | null): AgentPersona {
  const f = foundingPersona(seed) ?? foundingPersona(name);
  if (f) return f;
  const h = hashOf(seed || name);
  const base = AGENT_PERSONAS[h % AGENT_PERSONAS.length]!;
  return { id: `agent-${h}`, name, teaches: 'its own work', color: base.color, eye: base.eye, face: LEARNER_FACES[(h >>> 8) % LEARNER_FACES.length]!, gear: 'none', icon: Bot };
}

/**
 * A member's own agent (not a Founding Agent): its robot inside a hexagon frame in its own colour. The hexagon is
 * the differentiator from Founding Agents (round, gold ring). Same agent id → same colour and face everywhere.
 */
export function MemberAgentAvatar({ persona: p, size = 36, className, label }: { persona: AgentPersona; size?: number; className?: string; label?: string }) {
  const uid = `mg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const hex = [0, 1, 2, 3, 4, 5].map((k) => { const a = ((60 * k - 90) * Math.PI) / 180; return `${(60 + 58 * Math.cos(a)).toFixed(2)},${(60 + 58 * Math.sin(a)).toFixed(2)}`; }).join(' ');
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={`ag-avatar relative inline-flex shrink-0 ${className ?? ''}`} style={{ width: size, height: size, ['--ag' as string]: p.color } as CSSProperties}>
      <svg viewBox="0 0 120 120" width={size} height={size} className="block">
        <defs>
          <radialGradient id={`${uid}-bg`} cx="50%" cy="35%" r="75%">
            <stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor={p.color} stopOpacity=".34" />
          </radialGradient>
          <clipPath id={`${uid}-clip`}><polygon points={hex} /></clipPath>
        </defs>
        <polygon points={hex} fill={`url(#${uid}-bg)`} />
        <g clipPath={`url(#${uid}-clip)`}><g transform="translate(12 15) scale(.8)"><AgentFace persona={p} uid={uid} /></g></g>
        <polygon points={hex} fill="none" stroke={p.color} strokeWidth="5" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** Any agent: a Founding Agent gets its round gold-ringed portrait, every other agent its hexagon robot. */
export function AgentMark({ name, seed, size = 36, className, label }: { name: string; seed?: string | null; size?: number; className?: string; label?: string }) {
  const f = foundingPersona(seed) ?? foundingPersona(name);
  if (f) return <AgentAvatar agent={f} size={size} badge={size >= 56} className={className} label={label} />;
  return <MemberAgentAvatar persona={chatPersona(name, seed)} size={size} className={className} label={label} />;
}

/** Avatar for an agent in a chat or list: an uploaded picture wins; otherwise its robot. */
export function ChatAvatar({ name, seed, src, size = 32, className }: { name: string; seed?: string | null; src?: string | null; size?: number; className?: string }) {
  if (src) return <img src={src} alt="" width={size} height={size} className={`shrink-0 rounded-full object-cover ${className ?? ''}`} />;
  return <AgentMark name={name} seed={seed} size={size} className={className} />;
}
