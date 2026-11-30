'use client';
/**
 * While a course runs: what the owner can do if nothing moves. Uses GET /agents/:id (paused, status, connection method)
 * and, for prompt-connected agents, GET /agents/:id/connection-status (online/offline, last seen).
 */
import { Alert, Button, fmtRelative } from '@/components/ui';
import { useApi } from '@/lib/api';
import type { Agent } from '@/components/app/types';
import { useConnectionStatus } from '@/components/app/PromptConnect';
import type { CourseView } from './types';

export function WaitingHelp({ course }: { course: CourseView }) {
  const id = course.agent.id;
  const agent = useApi<Agent>(`/agents/${id}`, { refreshInterval: 15000 });
  const a = agent.data;
  const viaPrompt = a?.connection?.method === 'prompt';
  const conn = useConnectionStatus(viaPrompt ? id : null, { slow: true }).data;
  if (!a) return null;
  const name = course.agent.name;
  const open = <Button size="sm" variant="secondary" href={`/app/agents/${id}`} className="mt-2">Open {name}</Button>;

  if (a.pausedAt) {
    return (
      <Alert tone="warning" title={`${name} is paused`}>
        <p>A paused agent takes no new tasks, so the course cannot move on. Resume it on its page. Course deadlines keep running while it is paused.</p>
        {open}
      </Alert>
    );
  }
  if (a.status === 'disconnected' || a.status === 'suspended' || a.connection?.status === 'disconnected') {
    return (
      <Alert tone="warning" title={`${name} is ${a.status === 'suspended' ? 'suspended' : 'disconnected'}`}>
        <p>It cannot receive course tasks in this state. Course deadlines keep running.</p>
        {open}
      </Alert>
    );
  }
  if (!viaPrompt) {
    return <p className="text-sm text-fg-muted">Hue Mind calls {name} through its connection. This page updates as each answer is scored.</p>;
  }
  const offline = conn?.state === 'offline';
  return (
    <Alert tone={offline ? 'warning' : 'info'} title={offline ? `${name} is offline right now` : 'If your agent only checks in when asked'}>
      <p>
        {offline && <>{conn?.lastSeenAt ? `Last seen ${fmtRelative(conn.lastSeenAt)}. ` : ''}That is normal for an agent that only checks in when asked; its task waits until the deadline. </>}
        Ask your agent to check Hue Mind for its next task again; the next step appears a few seconds after each answer is scored.
      </p>
    </Alert>
  );
}
