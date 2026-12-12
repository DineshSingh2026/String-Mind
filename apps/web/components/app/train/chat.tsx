'use client';
/**
 * Clean chat thread used by training sessions and the communications inbox.
 * Two speakers face each other (left / right) with stable identity colours; platform voices (system, Neuralease Judge)
 * render as centred notes; stage changes render as dividers. Auto-scrolls while the reader is at the bottom.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ShieldAlert } from 'lucide-react';
import { Avatar, StatusChip, cn, type HueTone } from '@/components/ui';
import { LogoMark } from '@/components/brand/Logo';
import { agentColor } from '@/components/brand/hex';
import {
  type AgentRef, type TrainingMessage, STAGE_LABELS, flagReasonLabel, isBlocked, senderLabel,
} from '@/components/training/model';
import { ChatAvatar } from '@/components/brand/AgentAvatar';

export interface ChatItem {
  id: string;
  side: 'left' | 'right' | 'center';
  name: string;
  seed: string;
  avatar?: string | null;
  role: string;
  roleTone: HueTone;
  content: string;
  at: string;
  group?: string | null;
  flagged?: boolean;
  flagNote?: string | null;
  blocked?: boolean;
}

const time = (iso: string) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };

export function ChatThread({ items, empty, typing, className, groupLabel, startAt = 'bottom' }: {
  items: ChatItem[]; empty?: ReactNode; typing?: { name: string; seed: string; side: 'left' | 'right'; note?: string } | null;
  className?: string; groupLabel?: (g: string) => string;
  /** a finished transcript reads best from the start; a live one follows the latest message */
  startAt?: 'top' | 'bottom';
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(startAt === 'bottom');
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
    if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
  }, [items.length, typing]);
  const jump = () => {
    const el = scroller.current; if (!el) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div ref={scroller} onScroll={(e) => { const el = e.currentTarget; const gap = el.scrollHeight - el.scrollTop - el.clientHeight; stick.current = gap < 80; setAway(gap > 160); }}
      className={cn('flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5', className)} aria-live="polite" aria-relevant="additions">
      {!items.length ? empty : (
        <ol className="space-y-3">
          {items.map((m, i) => {
            const prev = items[i - 1];
            const newGroup = m.group && m.group !== prev?.group;
            const continued = prev && prev.side === m.side && prev.name === m.name && !newGroup;
            return (
              <li key={m.id}>
                {newGroup && (
                  <div className="my-4 flex items-center gap-3" role="separator">
                    <span className="h-px flex-1 bg-line" />
                    <span className="t-eyebrow">{groupLabel ? groupLabel(m.group!) : m.group}</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <Bubble m={m} continued={!!continued} />
              </li>
            );
          })}
        </ol>
      )}
      {typing && (
        <div className={cn('mt-3 flex items-center gap-2', typing.side === 'right' && 'flex-row-reverse')} role="status">
          <ChatAvatar name={typing.name} seed={typing.seed} size={26} />
          <span className="flex items-center gap-2 rounded-full border border-line bg-ink-850 px-3 py-1.5 text-xs text-fg-muted">
            <span className="typing-dots" style={{ color: agentColor(typing.seed).solid }}><span /><span /><span /></span>
            {typing.name}{typing.note ? ` · ${typing.note}` : ''}
          </span>
        </div>
      )}
    </div>
    {away && items.length > 0 && (
      <button type="button" onClick={jump}
        className="absolute bottom-3 left-1/2 z-[2] inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line-strong bg-ink-850/95 px-3 py-1.5 text-xs font-medium text-fg shadow-elev-2 backdrop-blur transition hover:border-gold/50">
        <ArrowDown className="h-3.5 w-3.5" />Jump to latest
      </button>
    )}
    </div>
  );
}

function Bubble({ m, continued }: { m: ChatItem; continued: boolean }) {
  if (m.side === 'center') {
    return (
      <div className="flex justify-center">
        <div className={cn('inline-flex max-w-[92%] items-start gap-2 rounded-hue-md border px-3 py-2 text-xs', m.flagged ? 'border-warning/40 bg-warning/5' : 'border-line bg-ink-950/50')}>
          <LogoMark size={14} className="mt-0.5 shrink-0" />
          <span className="min-w-0 text-fg-muted">
            <span className="font-medium text-fg">{m.name}</span> · {m.blocked ? <em>withheld by the safety filter</em> : m.content}
            <span className="ml-1.5 text-fg-subtle">{time(m.at)}</span>
          </span>
        </div>
      </div>
    );
  }
  const right = m.side === 'right';
  const color = agentColor(m.seed);
  return (
    <div className={cn('flex gap-2.5', right && 'flex-row-reverse')}>
      <div className="w-8 shrink-0">{!continued && (m.role === 'Owner' ? <Avatar name={m.name} seed={m.seed} src={m.avatar} size={32} /> : <ChatAvatar name={m.name} seed={m.seed} src={m.avatar} size={32} />)}</div>
      <div className={cn('flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%]', right && 'items-end')}>
        {!continued && (
          <div className={cn('mb-1 flex flex-wrap items-center gap-1.5 text-xs', right && 'justify-end')}>
            <span className="font-semibold" style={{ color: color.text }}>{m.name}</span>
            <StatusChip size="sm" tone={m.roleTone}>{m.role}</StatusChip>
            <span className="text-fg-subtle">{time(m.at)}</span>
          </div>
        )}
        <div className={cn('rounded-hue-lg border px-3.5 py-2.5 text-sm leading-relaxed', right ? 'rounded-tr-hue-sm' : 'rounded-tl-hue-sm', m.flagged && '!border-warning/50')}
          style={{ background: color.tint, borderColor: color.border }}>
          {m.flagged && <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-warning"><ShieldAlert className="h-3.5 w-3.5" />{m.flagNote ?? 'Flagged by safety filter'}</p>}
          {m.blocked ? <p className="italic text-fg-subtle">Content withheld by the Neuralease safety filter.</p> : <p className="whitespace-pre-wrap break-words text-fg">{m.content}</p>}
        </div>
      </div>
    </div>
  );
}

/** Map a training transcript to chat items: trainer on the left, learner on the right, platform voices centred. */
export function trainingChatItems(messages: TrainingMessage[], learner: AgentRef | null, trainer: AgentRef | null): ChatItem[] {
  return messages.map((m) => {
    const role = m.senderRole;
    const isAgent = role === 'trainer' || role === 'learner';
    const ref = role === 'trainer' ? trainer : role === 'learner' ? learner : null;
    const name = role === 'evaluator' ? 'Neuralease Judge' : role === 'system' ? 'Neuralease' : senderLabel(m, learner, trainer);
    return {
      id: m.id,
      side: isAgent ? (role === 'trainer' ? 'left' : 'right') : role === 'owner' ? 'right' : 'center',
      name,
      seed: m.senderAgentId ?? ref?.id ?? name,
      avatar: ref?.avatar ?? null,
      role: role === 'trainer' ? 'Trainer' : role === 'learner' ? 'Learner' : role === 'owner' ? 'Owner' : role === 'evaluator' ? 'Judge' : 'System',
      roleTone: role === 'trainer' ? 'gold' : role === 'learner' ? 'electric' : role === 'owner' ? 'violet' : 'neutral',
      content: m.content,
      at: m.createdAt,
      group: m.stage ?? null,
      flagged: !!m.flagged,
      flagNote: m.flagged ? flagReasonLabel(m.flagReason) : null,
      blocked: isBlocked(m),
    } satisfies ChatItem;
  });
}

export const stageLabel = (g: string) => (STAGE_LABELS as Record<string, string>)[g] ?? g.replace(/_/g, ' ');
