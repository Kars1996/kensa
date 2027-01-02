import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { IssueField } from '@/lib/bindings.gen';
import { numberFrom } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { ChoiceList } from '../../-components/issue-picker';
import { PropertyRow } from './property-row';
import { VALUE, ValueBox } from './value-box';

const copy = COPY.issues.detail;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const FLAGS = [
  { value: 'true', label: copy.yes },
  { value: 'false', label: copy.no }
];

/** What the row says for a value. A date reads as a date, and true and false as yes and no. */
function shownValue({ kind, value }: IssueField) {
  if (value === null) return null;
  if (kind === 'flag') return value === 'true' ? copy.yes : copy.no;
  if (kind !== 'date' || Number.isNaN(Date.parse(value))) return value;
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

/** The text a typed value is sent as, or `null` when the field does not take it. */
function typedValue(kind: IssueField['kind'], text: string) {
  if (kind === 'number') return numberFrom(text)?.toString() ?? null;
  if (kind !== 'date') return text;
  return DAY.test(text) && !Number.isNaN(Date.parse(text)) ? `${text}T00:00:00Z` : null;
}

function FieldValue({
  field,
  onSave
}: {
  field: IssueField;
  onSave: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = shownValue(field);
  const value = (
    <span className={cn('min-w-0 truncate', shown === null && 'text-foreground-subtle')}>
      {shown ?? copy.noValue}
    </span>
  );
  const choices =
    field.kind === 'flag'
      ? FLAGS
      : field.options.map((option) => ({ value: option, label: option }));
  if (choices.length === 0) {
    return (
      <ValueBox
        label={field.name}
        value={field.kind === 'date' ? (field.value?.slice(0, 10) ?? '') : (field.value ?? '')}
        placeholder={field.kind === 'date' ? copy.datePlaceholder : field.name}
        clearLabel={copy.clearValue}
        numeric={field.kind === 'number'}
        onSave={(text) => {
          if (text === '') return onSave(null);
          const typed = typedValue(field.kind, text);
          if (typed !== null) onSave(typed);
        }}
      >
        {value}
      </ValueBox>
    );
  }
  const pick = (next: string | null) => {
    setOpen(false);
    if (next !== field.value) onSave(next);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={field.name} className={VALUE}>
        {value}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-64 gap-0 p-0'>
        <ChoiceList
          label={field.name}
          choices={choices.map((choice) => ({ ...choice, checked: choice.value === field.value }))}
          onSelect={pick}
        />
        {field.value !== null && (
          <div className='border-t border-white/8 p-1.5'>
            <Button
              variant='ghost'
              size='sm'
              className='w-full justify-start'
              onClick={() => pick(null)}
            >
              {copy.clearValue}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

type Props = {
  fields: IssueField[];
  onSave: (field: IssueField, value: string | null) => void;
};

/**
 * The plain fields of an issue, such as remaining work and the ones an organisation added. Empty
 * ones stay behind a button, as a type can have many.
 */
export function IssueFields({ fields, onSave }: Props) {
  const [all, setAll] = useState(false);
  if (fields.length === 0) return null;
  const empty = fields.filter((field) => field.value === null).length;
  const shown = all ? fields : fields.filter((field) => field.value !== null);
  return (
    <>
      <div className='my-2 h-px bg-white/6' />
      {shown.map((field) => (
        <PropertyRow key={field.field} label={field.name}>
          <FieldValue field={field} onSave={(value) => onSave(field, value)} />
        </PropertyRow>
      ))}
      {empty > 0 && (
        <Button
          variant='ghost'
          size='sm'
          className='self-start px-2 text-foreground-subtle'
          onClick={() => setAll(!all)}
        >
          {all ? copy.hideEmptyFields : copy.showEmptyFields}
        </Button>
      )}
    </>
  );
}
