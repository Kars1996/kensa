import { useCallback } from 'react';

import { useQuery } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';

export type AiFeature = 'guide' | 'summary' | 'jobs';

const CACHE_LIMIT = 40;

/** The JSON object in a model's answer, which may have words or a code fence around it. */
export function extractJson<T>(text: string): T | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/**
 * Everything the UI needs to ask the user's own model: whether AI is switched on and usable,
 * which features are on, a way to ask, and a small saved cache so an answer is not paid for twice.
 */
export function useAi() {
  const [enabled] = useSetting('aiEnabled');
  const [provider] = useSetting('aiProvider');
  const [model] = useSetting('aiModel');
  const [baseUrl] = useSetting('aiBaseUrl');
  const [features] = useSetting('aiFeatures');
  const [cache, setCache] = useSetting('aiCache');
  const { data: keySaved = false } = useQuery({
    queryKey: ['ai-key-saved'],
    queryFn: () => commands.aiKeySaved(),
    staleTime: 60_000
  });
  const { data: agents = [] } = useQuery({
    queryKey: ['ai-agents'],
    queryFn: () => commands.aiAgents(),
    staleTime: 10 * 60_000
  });
  const usable =
    provider === 'anthropic'
      ? keySaved
      : provider === 'openai'
        ? keySaved || baseUrl.trim() !== ''
        : (agents.find((agent) => agent.id === provider)?.installed ?? false);
  const ready = enabled && usable;
  const complete = useCallback(
    (system: string, prompt: string) =>
      commands.aiComplete({ provider, model, baseUrl }, system, prompt),
    [provider, model, baseUrl]
  );
  const remember = useCallback(
    (key: string, value: string) => {
      const next = { ...cache, [key]: value };
      const keys = Object.keys(next);
      // The oldest answers go first, so the setting stays small.
      for (const old of keys.slice(0, Math.max(0, keys.length - CACHE_LIMIT))) delete next[old];
      setCache(next);
    },
    [cache, setCache]
  );
  return {
    ready,
    usable,
    provider,
    model,
    /** `true` when AI is usable and this feature is switched on. */
    on: (feature: AiFeature) => ready && features[feature] !== false,
    complete,
    cached: (key: string) => cache[key] ?? null,
    remember,
    forget: (key: string) => {
      const next = { ...cache };
      delete next[key];
      setCache(next);
    }
  };
}
