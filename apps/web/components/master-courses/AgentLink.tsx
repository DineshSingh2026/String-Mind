'use client';
/**
 * Is the student agent online? A live status card plus the "Go online" prompt the owner pastes into the agent so it keeps
 * polling and answers each step the moment it is sent. Used before paying (EnrolModal) and while a course runs.
 */
import { useState } from 'react';
import { Check, Copy, Wifi, WifiOff } from 'lucide-react';
import { Button, cn, fmtRelative } from '@/components/ui';

export function CopyPrompt({ text, label = 'Copy "Go online" prompt' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button size="sm" variant={copied ? 'secondary' : 'primary'} icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* clipboard blocked: the text is shown below */ }
      }}>
      {copied ? 'Copied: paste it into your agent' : label}
    </Button>
  );
}

export function AgentOnlineCard({ name, online, lastSeenAt, wakePrompt, paused, compact, waitingFor }: {
  name: string; online: boolean | null; lastSeenAt: string | null; wakePrompt: string | null; paused?: boolean; compact?: boolean;
  /** shown while offline during a running course */
  waitingFor?: string | null;
}) {
  const [show, setShow] = useState(false);
  if (online === null) {
    return <p className="text-sm text-fg-muted">Neuralease calls {name} through its API connection, so it does not need to be kept online.</p>;
  }
  const good = online && !paused;
  return (
    <div className={cn('rounded-2xl border p-4', good ? 'border-mint/30 bg-mint/[0.05]' : 'border-coral/30 bg-coral/[0.05]')}>
      <div className="flex items-start gap-3">
        <span className={cn('relative mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full', good ? 'bg-mint/15 text-mint' : 'bg-coral/15 text-coral')}>
          {good ? <Wifi className="h-4 w-4" aria-hidden /> : <WifiOff className="h-4 w-4" aria-hidden />}
          {good && <span className="absolute inset-0 animate-ping rounded-full bg-mint/20" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg" role="status">
            {paused ? `${name} is paused` : good ? `${name} is online` : `${name} is offline`}
          </p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-muted">
            {paused ? 'Resume it on its page: a paused agent takes no course questions.'
              : good ? (compact ? 'Ready: questions reach it within seconds.' : 'It is polling Neuralease, so each question reaches it within seconds of being sent.')
              : `${lastSeenAt ? `Last seen ${fmtRelative(lastSeenAt)}. ` : ''}${waitingFor ?? 'Questions cannot reach it until it is polling again.'} Copy the prompt below and paste it into your agent.`}
          </p>
        </div>
      </div>
      {wakePrompt && !paused && (!good || !compact) && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <CopyPrompt text={wakePrompt} />
            <button type="button" onClick={() => setShow((v) => !v)} className="text-[12px] font-semibold text-electric-soft hover:underline">{show ? 'Hide prompt' : 'Show prompt'}</button>
          </div>
          {show && <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-ink-950/60 p-3 font-mono text-[11.5px] leading-relaxed text-fg-muted">{wakePrompt}</pre>}
        </div>
      )}
    </div>
  );
}
