import { useCallback, useMemo } from 'react';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { runJson, type JsonAsk } from '@/lib/ai-json';
import { commands } from '@/lib/ipc';
import { read, write } from '@/lib/notify';

export type AiFeature =
  | 'guide'
  | 'summary'
  | 'jobs'
  | 'review'
  | 'checks'
  | 'prDescription'
  | 'conflicts'
  | 'judge';

const CACHE_LIMIT = 40;

type AiConfig = Parameters<typeof commands.aiComplete>[0];

/** Ask the saved model for plain text, from anywhere. */
export function askAi(queryClient: QueryClient, system: string, prompt: string, maxTokens = 3000) {
  return commands.aiComplete(
    {
      provider: read(queryClient, 'aiProvider'),
      model: read(queryClient, 'aiModel'),
      baseUrl: read(queryClient, 'aiBaseUrl'),
      promptOnly: read(queryClient, 'aiStructured') === 'prompt'
    },
    system,
    prompt,
    maxTokens
  );
}

export { extractJson } from '@/lib/ai-json';

/** Ask the saved model for a JSON answer, from anywhere. Background work uses it, since it has no component to read settings from. */
export function askAiJson<T>(queryClient: QueryClient, ask: JsonAsk<T>): Promise<T> {
  const config: AiConfig = {
    provider: read(queryClient, 'aiProvider'),
    model: read(queryClient, 'aiModel'),
    baseUrl: read(queryClient, 'aiBaseUrl'),
    promptOnly: read(queryClient, 'aiStructured') === 'prompt'
  };
  return sendJson(config, ask);
}

/** One schema-checked answer. The core enforces the schema where the provider can, and this checks it again. */
function sendJson<T>(config: AiConfig, ask: JsonAsk<T>): Promise<T> {
  return runJson(ask, (prompt, attempt) =>
    commands.aiCompleteJson(
      config,
      ask.system,
      prompt,
      ask.name,
      JSON.stringify(ask.schema),
      ask.maxTokens,
      attempt
    )
  );
}

/** Save an answer in the small cache. The oldest answers go first. */
export function storeAi(queryClient: QueryClient, key: string, value: string) {
  const next = { ...read(queryClient, 'aiCache'), [key]: value };
  const keys = Object.keys(next);
  for (const old of keys.slice(0, Math.max(0, keys.length - CACHE_LIMIT))) delete next[old];
  write(queryClient, 'aiCache', next);
}

export function loadAi(queryClient: QueryClient, key: string): string | null {
  return read(queryClient, 'aiCache')[key] ?? null;
}

/** Whether AI is switched on, usable and wanted for a feature, read outside a component. */
export function aiReady(queryClient: QueryClient, feature: AiFeature) {
  const provider = read(queryClient, 'aiProvider');
  const keySaved = queryClient.getQueryData<boolean>(['ai-key-saved']) ?? false;
  const agents =
    queryClient.getQueryData<Array<{ id: string; installed: boolean }>>(['ai-agents']) ?? [];
  const usable =
    provider === 'anthropic'
      ? keySaved
      : provider === 'openai'
        ? keySaved || read(queryClient, 'aiBaseUrl').trim() !== ''
        : agents.some((agent) => agent.id === provider && agent.installed);
  return (
    read(queryClient, 'aiEnabled') && usable && read(queryClient, 'aiFeatures')[feature] !== false
  );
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
  const [structured] = useSetting('aiStructured');
  const [features] = useSetting('aiFeatures');
  const [cache] = useSetting('aiCache');
  const queryClient = useQueryClient();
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
  const config = useMemo<AiConfig>(
    () => ({ provider, model, baseUrl, promptOnly: structured === 'prompt' }),
    [provider, model, baseUrl, structured]
  );
  const complete = useCallback(
    (system: string, prompt: string, maxTokens: number) =>
      commands.aiComplete(config, system, prompt, maxTokens),
    [config]
  );
  const completeJson = useCallback(<T>(ask: JsonAsk<T>) => sendJson(config, ask), [config]);
  const remember = useCallback(
    (key: string, value: string) => storeAi(queryClient, key, value),
    [queryClient]
  );
  const forgetKey = useCallback(
    (key: string) => {
      const next = { ...read(queryClient, 'aiCache') };
      delete next[key];
      write(queryClient, 'aiCache', next);
    },
    [queryClient]
  );
  return {
    ready,
    usable,
    provider,
    model,
    /** `true` when AI is usable and this feature is switched on. */
    on: (feature: AiFeature) => ready && features[feature] !== false,
    complete,
    completeJson,
    cached: (key: string) => cache[key] ?? null,
    remember,
    forget: forgetKey
  };
}
