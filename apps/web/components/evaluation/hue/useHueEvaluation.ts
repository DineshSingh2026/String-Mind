'use client';
/**
 * Live Neuralease Evaluation state for one agent: GET /agents/:id/evaluation, refreshed by realtime events on
 * `hue-evaluation:<agentId>` and by polling while a run is active (fallback when the socket is down).
 */
import { useCallback } from 'react';
import { api, errorMessage, useApi, ApiError } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import { useToast } from '@/components/ui';
import { isActiveRun, type HueHistoryItem, type HueOverview, type HueRecommendations } from './types';

export function useHueEvaluation(agentId: string | null | undefined) {
  const key = agentId ? `/agents/${agentId}/evaluation` : null;
  const q = useApi<HueOverview>(key, {
    refreshInterval: (d) => (isActiveRun(d?.current) ? 5000 : 0),
    keepPreviousData: true,
  });
  const { mutate } = q;
  const { connected } = useRealtime(agentId ? `hue-evaluation:${agentId}` : null, () => { void mutate(); });
  return { ...q, connected, running: isActiveRun(q.data?.current) };
}

export function useHueHistory(agentId: string | null | undefined, limit = 20) {
  return useApi<{ items: HueHistoryItem[] }>(agentId ? `/agents/${agentId}/evaluation/history?limit=${limit}` : null);
}

export function useHueRecommendations(agentId: string | null | undefined, enabled = true) {
  return useApi<HueRecommendations>(agentId && enabled ? `/agents/${agentId}/evaluation/recommendations` : null);
}

/** Start / re-run and cancel with toasts that explain the API's refusal codes in plain words. */
export function useHueActions(agentId: string | null | undefined, onChange?: () => void) {
  const toast = useToast();
  const start = useCallback(async () => {
    if (!agentId) return false;
    try {
      await api.post(`/agents/${agentId}/evaluation`);
      toast('success', 'Neuralease Evaluation started — results stream in live.');
      onChange?.();
      return true;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      const msg = code === 'in_progress' ? 'An evaluation is already running for this agent.'
        : code === 'cooldown' ? errorMessage(e)
        : code === 'not_connected' ? 'Connect the agent first — Neuralease Evaluation needs to reach it.'
        : code === 'disabled' ? 'Neuralease Evaluation is paused platform-wide by the administrators.'
        : errorMessage(e);
      toast('danger', msg);
      return false;
    }
  }, [agentId, onChange, toast]);
  const cancel = useCallback(async () => {
    if (!agentId) return false;
    try {
      await api.post(`/agents/${agentId}/evaluation/cancel`);
      toast('info', 'Evaluation cancelled.');
      onChange?.();
      return true;
    } catch (e) { toast('danger', errorMessage(e)); return false; }
  }, [agentId, onChange, toast]);
  return { start, cancel };
}
