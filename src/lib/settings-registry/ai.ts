import { COPY, WORK_COPY } from '@/constants';

import { toggle, toggleIn, choice, text, action } from './helpers';
import type { SettingEntry } from './types';

const ai = COPY.settings.ai;

export const AI_ENTRIES: SettingEntry[] = [
  // AI
  toggle('aiEnabled', {
    id: 'ai-enabled',
    title: ai.enable,
    hint: ai.enableHint,
    keywords: ['ai', 'llm', 'model', 'assistant', 'gpt', 'claude', 'on', 'off', 'enable'],
    page: 'ai'
  }),
  choice(
    'aiProvider',
    (['anthropic', 'openai', 'claude-code', 'codex'] as const).map((value) => ({
      value,
      label: ai.providers[value]
    })),
    {
      id: 'ai-provider',
      title: ai.provider,
      hint: ai.providerHint,
      keywords: ['anthropic', 'openai', 'claude code', 'codex', 'model provider', 'llm'],
      page: 'ai'
    }
  ),
  action({
    id: 'ai-key',
    title: ai.key,
    hint: ai.keyNeeded,
    keywords: ['api key', 'token', 'secret', 'password', 'keychain', 'credentials'],
    page: 'ai'
  }),
  text('aiBaseUrl', {
    id: 'ai-base-url',
    title: ai.baseUrl,
    hint: ai.baseUrlHint,
    keywords: ['endpoint', 'url', 'openai compatible', 'proxy', 'ollama', 'local model'],
    page: 'ai'
  }),
  text('aiModel', {
    id: 'ai-model',
    title: ai.model,
    hint: ai.modelHint,
    keywords: ['sonnet', 'opus', 'haiku', 'gpt', 'llm', 'name'],
    page: 'ai'
  }),
  choice(
    'aiStructured',
    (['automatic', 'prompt'] as const).map((value) => ({
      value,
      label: ai.structuredOptions[value]
    })),
    {
      id: 'ai-structured',
      title: ai.structured,
      hint: ai.structuredHint,
      keywords: ['json', 'schema', 'structured output', 'tool call', 'prompt only', 'format'],
      page: 'ai'
    }
  ),
  action({
    id: 'ai-test',
    title: ai.test,
    hint: ai.testHint,
    keywords: ['check', 'try', 'connection', 'works'],
    page: 'ai'
  }),
  ...(['guide', 'summary', 'jobs', 'review', 'prDescription', 'conflicts', 'judge'] as const).map(
    (feature) =>
      toggleIn('aiFeatures', feature, true, {
        id: `ai-feature-${feature}`,
        title: ai.features[feature].title,
        hint: ai.features[feature].hint,
        keywords: ['ai', 'feature', 'llm', feature],
        page: 'ai'
      })
  ),
  toggle('judgeAuto', {
    id: 'judge-auto',
    title: WORK_COPY.judge.settings.auto,
    hint: WORK_COPY.judge.settings.autoHint,
    keywords: ['judge', 'comments', 'threads', 'automatic', 'open a request', 'tokens'],
    page: 'ai'
  }),
  choice(
    'judgeMaxThreads',
    [6, 12, 24, 48].map((value) => ({ value, label: String(value) })),
    {
      id: 'judge-max',
      title: WORK_COPY.judge.settings.max,
      hint: WORK_COPY.judge.settings.maxHint,
      keywords: ['judge', 'batch', 'limit', 'threads', 'cap'],
      page: 'ai'
    }
  ),
  choice(
    'aiAutoGuide',
    (['off', 'open', 'review', 'all'] as const).map((value) => ({
      value,
      label: ai.autoOptions[value]
    })),
    {
      id: 'ai-auto-guide',
      title: ai.autoGuide,
      hint: ai.autoGuideHint,
      keywords: ['automatic', 'guide', 'draft', 'tokens', 'cost'],
      page: 'ai'
    }
  )
];
