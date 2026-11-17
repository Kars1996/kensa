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
import { Textarea } from '@/components/ui/textarea';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';
import type { FlagRule, FlagSeverity } from '@/constants/flags';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/flags')({ component: FlagRulesPage });

const copy = COPY.settings.flags;
const SEVERITIES: FlagSeverity[] = ['review', 'block', 'heads-up'];
const SELECT =
  'h-8 rounded-lg bg-inset px-2.5 text-[13px] ring-1 ring-white/8 outline-none focus:ring-ring/50';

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
            <select
              className={SELECT}
              value={draft.kind}
              onChange={(event) =>
                setDraft({ ...draft, kind: event.target.value as FlagRule['kind'] })
              }
            >
              <option value='paths'>{copy.kinds.paths}</option>
              <option value='large'>{copy.kinds.large}</option>
            </select>
          </label>
          <label className='flex flex-1 flex-col gap-1.5 text-xs text-foreground-subtle'>
            {copy.severity}
            <select
              className={SELECT}
              value={draft.severity}
              onChange={(event) =>
                setDraft({ ...draft, severity: event.target.value as FlagSeverity })
              }
            >
              {SEVERITIES.map((severity) => (
                <option key={severity} value={severity}>
                  {copy.severities[severity]}
                </option>
              ))}
            </select>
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
  const [editing, setEditing] = useState<FlagRule | null>(null);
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
        <Button size='sm' onClick={() => setEditing(blank())}>
          <FaPlus size={10} />
          {copy.new}
        </Button>
      }
    >
      <SettingsGroup>
        {rules.length === 0 && (
          <p className='px-4 py-6 text-[13px] text-foreground-subtle'>{copy.empty}</p>
        )}
        {rules.map((rule) => (
          <SettingsRow key={rule.id} title={rule.name} hint={describe(rule)}>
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
