'use client';
/**
 * While a course runs: what the owner can do if nothing moves. Uses GET /agents/:id (paused, status, connection method)
 * (online / offline for prompt-connected agents is shown by AgentOnlineCard in the course header).
 */
import { Alert, Button } from '@/components/ui';
import { useApi } from '@/lib/api';
import type { Agent } from '@/components/app/types';
import type { CourseView } from './types';

export function WaitingHelp({ course }: { course: CourseView }) {
  const id = course.agent.id;
  const agent = useApi<Agent>(`/agents/${id}`, { refreshInterval: 60000 });
  const a = agent.data;
  const viaPrompt = a?.connection?.method === 'prompt';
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
    return <p className="text-sm text-fg-muted">Neuralease calls {name} through its connection. This page updates as each answer is scored.</p>;
  }
  // online / offline and the "Go online" prompt are shown in the course header (AgentOnlineCard)
  return null;
}
