import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { useAi } from '@/lib/ai';
import { commands, describeError } from '@/lib/ipc';

import { AI_TOKENS, COPY } from '@/constants';

import { JudgeSettings } from './-components/judge-settings';
import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/ai')({ component: AiPage });

const copy = COPY.settings.ai;

const CUSTOM = '__custom';

const SUGGESTED: Record<string, Array<{ id: string; label: string }>> = {
  anthropic: [
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' }
  ],
  openai: [],
  'claude-code': [
    { id: '', label: "Claude Code's default" },
    { id: 'sonnet', label: 'Sonnet' },
    { id: 'opus', label: 'Opus' },
    { id: 'haiku', label: 'Haiku' }
  ],
  codex: []
};

function AiPage() {
  const queryClient = useQueryClient();
  const ai = useAi();
  const [enabled, setEnabled] = useSetting('aiEnabled');
  const [provider, setProvider] = useSetting('aiProvider');
  const [model, setModel] = useSetting('aiModel');
  const [baseUrl, setBaseUrl] = useSetting('aiBaseUrl');
  const [features, setFeatures] = useSetting('aiFeatures');
  const [auto, setAuto] = useSetting('aiAutoGuide');
  const [structured, setStructured] = useSetting('aiStructured');
  const [key, setKey] = useState('');
  const { data: keySaved = false } = useQuery({
    queryKey: ['ai-key-saved'],
    queryFn: () => commands.aiKeySaved()
  });
  const { data: agents = [] } = useQuery({
    queryKey: ['ai-agents'],
    queryFn: () => commands.aiAgents()
  });
  const refreshKey = () => queryClient.invalidateQueries({ queryKey: ['ai-key-saved'] });
  const saveKey = useMutation({
    mutationFn: () => commands.aiSetKey(key),
    onSuccess: async () => {
      setKey('');
      await refreshKey();
    }
  });
  const clearKey = useMutation({ mutationFn: () => commands.aiClearKey(), onSuccess: refreshKey });
  const test = useMutation({
    mutationFn: () => ai.complete(copy.testSystem, copy.testPrompt, AI_TOKENS.test)
  });
  const usesKey = provider === 'anthropic' || provider === 'openai';
  const listed = SUGGESTED[provider] ?? [];
  const inList = listed.some((item) => item.id === model);
  const [customModel, setCustomModel] = useState(false);
  const agent = agents.find((item) => item.id === provider);
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <SettingsRow settingId='ai-enabled' title={copy.enable} hint={copy.enableHint}>
          <Toggle checked={enabled} onChange={setEnabled} label={copy.enable} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow settingId='ai-provider' title={copy.provider} hint={copy.providerHint}>
          <SelectField
            aria-label={copy.provider}
            value={provider}
            onValueChange={(value) => {
              setProvider(value);
              setCustomModel(false);
              setModel(SUGGESTED[value]?.[0]?.id ?? '');
            }}
            options={(['anthropic', 'openai', 'claude-code', 'codex'] as const).map((id) => ({
              value: id,
              label: copy.providers[id]
            }))}
          />
        </SettingsRow>
        {!usesKey && (
          <SettingsRow
            title={copy.agent}
            hint={agent?.installed ? copy.agentFound(agent.version ?? '') : copy.agentMissing}
          />
        )}
        {usesKey && (
          <SettingsRow
            settingId='ai-key'
            title={copy.key}
            hint={
              keySaved ? copy.keySaved : provider === 'openai' ? copy.keyOptional : copy.keyNeeded
            }
          >
            <Input
              type='password'
              autoComplete='off'
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={provider === 'anthropic' ? 'sk-ant-…' : 'sk-…'}
              className='w-56 font-mono'
            />
            <Button
              variant='secondary'
              size='sm'
              disabled={!key.trim() || saveKey.isPending}
              onClick={() => saveKey.mutate()}
            >
              {copy.saveKey}
            </Button>
            {keySaved && (
              <Button variant='ghost' size='sm' onClick={() => clearKey.mutate()}>
                {copy.removeKey}
              </Button>
            )}
          </SettingsRow>
        )}
        {provider === 'openai' && (
          <SettingsRow settingId='ai-base-url' title={copy.baseUrl} hint={copy.baseUrlHint}>
            <Input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder='https://api.openai.com/v1'
              className='w-72 font-mono'
            />
          </SettingsRow>
        )}
        <SettingsRow
          settingId='ai-model'
          title={copy.model}
          hint={usesKey ? copy.modelHint : copy.modelAgentHint}
        >
          {listed.length > 0 && (
            <SelectField
              aria-label={copy.model}
              value={customModel ? CUSTOM : inList ? model : CUSTOM}
              onValueChange={(value) => {
                if (value === CUSTOM) {
                  setCustomModel(true);
                  return;
                }
                setCustomModel(false);
                setModel(value);
              }}
              options={[
                ...listed.map((item) => ({ value: item.id, label: item.label })),
                { value: CUSTOM, label: copy.otherModel }
              ]}
            />
          )}
          {(listed.length === 0 || customModel || !inList) && (
            <Input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder={usesKey ? copy.modelPlaceholder : copy.modelDefault}
              className='w-52 font-mono'
              aria-label={copy.model}
            />
          )}
        </SettingsRow>
        <SettingsRow
          settingId='ai-test'
          title={copy.test}
          hint={
            test.isPending
              ? copy.testing
              : test.isError
                ? describeError(test.error)
                : test.isSuccess
                  ? copy.testOk(test.data.slice(0, 80))
                  : copy.testHint
          }
        >
          <Button
            variant='secondary'
            size='sm'
            disabled={test.isPending}
            onClick={() => test.mutate()}
          >
            {copy.testButton}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup>
        {(
          [
            'guide',
            'summary',
            'jobs',
            'review',
            'checks',
            'prDescription',
            'conflicts',
            'judge'
          ] as const
        ).map((feature) => (
          <SettingsRow
            key={feature}
            settingId={`ai-feature-${feature}`}
            title={copy.features[feature].title}
            hint={copy.features[feature].hint}
          >
            <Toggle
              checked={features[feature] !== false}
              onChange={(value) => setFeatures({ ...features, [feature]: value })}
              label={copy.features[feature].title}
            />
          </SettingsRow>
        ))}
      </SettingsGroup>
      <JudgeSettings />
      <SettingsGroup>
        <SettingsRow settingId='ai-auto-guide' title={copy.autoGuide} hint={copy.autoGuideHint}>
          <SelectField
            aria-label={copy.autoGuide}
            value={auto}
            onValueChange={setAuto}
            options={(['off', 'open', 'review', 'all'] as const).map((id) => ({
              value: id,
              label: copy.autoOptions[id]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='ai-structured' title={copy.structured} hint={copy.structuredHint}>
          <SelectField
            aria-label={copy.structured}
            value={structured}
            onValueChange={setStructured}
            options={(['automatic', 'prompt'] as const).map((id) => ({
              value: id,
              label: copy.structuredOptions[id]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>
      <ul className='flex flex-col gap-2 text-[13px] leading-5 text-foreground-muted'>
        {copy.rules.map((rule) => (
          <li key={rule.title}>
            <span className='font-medium text-foreground'>{rule.title}. </span>
            {rule.body}
          </li>
        ))}
      </ul>
    </SettingsPage>
  );
}
