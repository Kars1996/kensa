import { useState } from 'react';

import { createFileRoute } from '@tanstack/react-router';
import { FaPlus, FaTrash } from 'react-icons/fa';

import { FlagBadge } from '@/components/global/flag-badge';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { countHits } from '@/hooks/use-flag-hits';
import { useSetting } from '@/hooks/use-setting';
import { exportKensaConfig, parseKensaConfig } from '@/lib/kensa-config';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';
import type { FlagRule, FlagSeverity } from '@/constants/flags';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/flags')({ component: FlagRulesPage });

const copy = COPY.settings.flags;
const SEVERITIES: FlagSeverity[] = ['review', 'block', 'heads-up'];

const blank = (): FlagRule => ({
  id: crypto.randomUUID(),
  name: '',
  severity: 'review',
  kind: 'paths',
  patterns: [],
  threshold: 400,
  enabled: true
});

function describe(rule: FlagRule) {
  return rule.kind === 'large' ? copy.largeHint(rule.threshold) : rule.patterns.join(' · ');
}

function RuleDialog({
  rule,
  onSave,
  onClose
}: {
  rule: FlagRule | null;
  onSave: (rule: FlagRule) => void;
  onClose: () => void;
}) {
  // The form lives only while the dialog is open, so it starts fresh from the rule each time.
  const [draft, setDraft] = useState<FlagRule>(rule ?? blank());
  const valid =
    draft.name.trim() !== '' && (draft.kind === 'large' || draft.patterns.some((p) => p.trim()));
  return (
    <Dialog open={rule !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{copy.dialogTitle}</DialogTitle>
          <DialogDescription>{copy.dialogBody}</DialogDescription>
        </DialogHeader>
        <label className='flex flex-col gap-1.5 text-xs text-foreground-subtle'>
          {copy.name}
          <Input
            autoFocus
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </label>
        <div className='flex gap-3'>
          <label className='flex flex-1 flex-col gap-1.5 text-xs text-foreground-subtle'>
            {copy.kind}
            <SelectField
              aria-label={copy.kind}
              className='h-9'
              value={draft.kind}
              onValueChange={(kind) => setDraft({ ...draft, kind })}
              options={[
                { value: 'paths', label: copy.kinds.paths },
                { value: 'large', label: copy.kinds.large }
              ]}
            />
          </label>
          <label className='flex flex-1 flex-col gap-1.5 text-xs text-foreground-subtle'>
            {copy.severity}
            <SelectField
              aria-label={copy.severity}
              className='h-9'
              value={draft.severity}
              onValueChange={(severity) => setDraft({ ...draft, severity })}
              options={SEVERITIES.map((severity) => ({
                value: severity,
                label: copy.severities[severity]
              }))}
            />
          </label>
        </div>
        {draft.kind === 'paths' ? (
          <label className='flex flex-col gap-1.5 text-xs text-foreground-subtle'>
            {copy.patterns}
            <Textarea
              rows={4}
              value={draft.patterns.join('\n')}
              onChange={(event) => setDraft({ ...draft, patterns: event.target.value.split('\n') })}
              placeholder='src/auth/**'
              className='resize-none bg-well font-mono text-[12.5px]'
            />
            <span>{copy.patternsHint}</span>
          </label>
        ) : (
          <label className='flex flex-col gap-1.5 text-xs text-foreground-subtle'>
            {copy.threshold}
            <Input
              type='number'
              min={1}
              value={draft.threshold}
              onChange={(event) =>
                setDraft({ ...draft, threshold: Math.max(1, Number(event.target.value) || 1) })
              }
            />
            <span>{copy.thresholdHint}</span>
          </label>
        )}
        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {COPY.mr.cancel}
          </Button>
          <Button
            disabled={!valid}
            onClick={() =>
              onSave({
                ...draft,
                name: draft.name.trim(),
                patterns: draft.patterns.map((p) => p.trim()).filter(Boolean)
              })
            }
          >
            {copy.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FlagRulesPage() {
  const [rules, setRules] = useSetting('flagRules');
  const [categories, setCategories] = useSetting('fileCategories');
  const [hits] = useSetting('flagHits');
  const { showError } = useShellActions();
  const [editing, setEditing] = useState<FlagRule | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  /** Read a .kensa.yml the user picked, and add its rules or replace the current ones. */
  const importFile = async (file: File) => {
    try {
      const config = parseKensaConfig(await file.text());
      setRules(mode === 'replace' ? config.rules : [...rules, ...config.rules]);
      if (config.categories.length > 0) {
        setCategories(
          categories.map(
            (category) => config.categories.find((item) => item.id === category.id) ?? category
          )
        );
      }
    } catch (error) {
      showError(copy.importFailed, error instanceof Error ? error.message : String(error));
    }
  };
  const exportFile = () => {
    const blob = new Blob([exportKensaConfig(rules, categories)], { type: 'text/yaml' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = '.kensa.yml';
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const replace = (next: FlagRule) =>
    setRules(
      rules.some((rule) => rule.id === next.id)
        ? rules.map((rule) => (rule.id === next.id ? next : rule))
        : [...rules, next]
    );
  return (
    <SettingsPage
      title={copy.title}
      description={copy.description}
      actions={
        <div className='flex items-center gap-2'>
          <SelectField
            aria-label={copy.importMode}
            value={mode}
            onValueChange={setMode}
            options={[
              { value: 'merge', label: copy.importAdd },
              { value: 'replace', label: copy.importReplace }
            ]}
          />
          <label className='inline-flex h-8 cursor-pointer items-center rounded-lg bg-secondary px-3 text-[13px] font-medium transition-colors hover:bg-secondary/80'>
            {copy.import}
            <input
              type='file'
              accept='.yml,.yaml'
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
                event.target.value = '';
              }}
            />
          </label>
          <Button variant='secondary' size='sm' onClick={exportFile}>
            {copy.export}
          </Button>
          <Button size='sm' onClick={() => setEditing(blank())}>
            <FaPlus size={10} />
            {copy.new}
          </Button>
        </div>
      }
    >
      <SettingsGroup>
        {rules.length === 0 && (
          <p className='px-4 py-6 text-[13px] text-foreground-subtle'>{copy.empty}</p>
        )}
        {rules.map((rule) => (
          <SettingsRow
            key={rule.id}
            title={rule.name}
            hint={`${describe(rule)} · ${copy.hits(countHits(hits[rule.id]))}`}
          >
            <FlagBadge name={copy.severities[rule.severity]} severity={rule.severity} />
            <button
              type='button'
              onClick={() => setEditing(rule)}
              className='h-7 rounded-md px-2.5 text-xs text-foreground-muted transition-colors hover:bg-white/6 hover:text-foreground'
            >
              {copy.edit}
            </button>
            <button
              type='button'
              aria-label={copy.delete}
              data-tip={copy.delete}
              onClick={() => setRules(rules.filter((item) => item.id !== rule.id))}
              className='grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-negative'
            >
              <FaTrash size={11} />
            </button>
            <Toggle
              checked={rule.enabled}
              onChange={(enabled) => replace({ ...rule, enabled })}
              label={rule.name}
            />
          </SettingsRow>
        ))}
      </SettingsGroup>
      {editing && (
        <RuleDialog
          key={editing.id}
          rule={editing}
          onClose={() => setEditing(null)}
          onSave={(rule) => {
            replace(rule);
            setEditing(null);
          }}
        />
      )}
    </SettingsPage>
  );
}
