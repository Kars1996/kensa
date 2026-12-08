import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { FaTimes } from 'react-icons/fa';

import { Toggle } from '@/components/global/toggle';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { hostTitle } from '@/lib/hosts';
import { instancesQuery } from '@/lib/queries';

import { CONFLICT_COPY, PR_COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/pull-requests')({ component: PullRequestsPage });

const copy = PR_COPY.settings;

function PullRequestsPage() {
  const [strategy, setStrategy] = useSetting('prTargetStrategy');
  const [titleFrom, setTitleFrom] = useSetting('prTitleFrom');
  const [useTemplate, setUseTemplate] = useSetting('prUseTemplate');
  const [draft, setDraft] = useSetting('prDraftDefault');
  const [deleteSource, setDeleteSource] = useSetting('prDeleteSource');
  const [squash, setSquash] = useSetting('prSquash');
  const [uploadNames, setUploadNames] = useSetting('uploadNames');
  const [mergeBody, setMergeBody] = useSetting('mergeMessageBody');
  const [reviewers, setReviewers] = useSetting('prDefaultReviewers');
  const [autoAssign, setAutoAssign] = useSetting('prAutoAssign');
  const [linkWork, setLinkWork] = useSetting('prLinkWorkItems');
  const [openIn, setOpenIn] = useSetting('prOpenIn');
  const [features, setFeatures] = useSetting('aiFeatures');
  const [auto, setAuto] = useSetting('prAutoDescription');
  const [style, setStyle] = useSetting('prAiStyle');
  const [language, setLanguage] = useSetting('prAiLanguage');
  const [testPlan, setTestPlan] = useSetting('prAiTestPlan');
  const [noFiles, setNoFiles] = useSetting('prAiNoFileList');
  const [conflictStrategy, setConflictStrategy] = useSetting('conflictStrategy');
  const [conflictPush, setConflictPush] = useSetting('conflictPush');
  const [conflictDiff3, setConflictDiff3] = useSetting('conflictDiff3');
  const [conflictAutoOpen, setConflictAutoOpen] = useSetting('conflictAutoOpen');
  const { data: instances = [] } = useQuery(instancesQuery);

  // A saved list is for a host (`3`) or for one project on it (`3:group/project`).
  const saved = Object.entries(reviewers).filter(([, people]) => people.length > 0);
  const where = (key: string) => {
    const [id, ...rest] = key.split(':');
    const instance = instances.find((item) => String(item.id) === id);
    const host = instance ? hostTitle(instance) : `#${id}`;
    return rest.length > 0 ? `${host} · ${rest.join(':')}` : `${host} · ${copy.reviewersAll}`;
  };
  const remove = (key: string) => {
    const next = { ...reviewers };
    delete next[key];
    setReviewers(next);
  };
  const aiOn = features.prDescription !== false;

  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <SettingsRow settingId='pr-target' title={copy.target} hint={copy.targetHint}>
          <SelectField
            aria-label={copy.target}
            value={strategy}
            onValueChange={setStrategy}
            options={(['default', 'last'] as const).map((value) => ({
              value,
              label: copy.targetOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='pr-title-from' title={copy.titleFrom} hint={copy.titleFromHint}>
          <SelectField
            aria-label={copy.titleFrom}
            value={titleFrom}
            onValueChange={setTitleFrom}
            options={(['commit', 'branch', 'workItem'] as const).map((value) => ({
              value,
              label: copy.titleOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='pr-template' title={copy.template} hint={copy.templateHint}>
          <Toggle checked={useTemplate} onChange={setUseTemplate} label={copy.template} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow settingId='pr-draft' title={copy.draft} hint={copy.draftHint}>
          <Toggle checked={draft} onChange={setDraft} label={copy.draft} />
        </SettingsRow>
        <SettingsRow
          settingId='pr-delete-source'
          title={copy.deleteSource}
          hint={copy.deleteSourceHint}
        >
          <Toggle checked={deleteSource} onChange={setDeleteSource} label={copy.deleteSource} />
        </SettingsRow>
        <SettingsRow settingId='pr-squash' title={copy.squash} hint={copy.squashHint}>
          <Toggle checked={squash} onChange={setSquash} label={copy.squash} />
        </SettingsRow>
        <SettingsRow
          settingId='merge-message-body'
          title={copy.mergeBody}
          hint={copy.mergeBodyHint}
        >
          <SelectField
            aria-label={copy.mergeBody}
            value={mergeBody}
            onValueChange={setMergeBody}
            options={(['description', 'commits', 'none'] as const).map((value) => ({
              value,
              label: copy.mergeBodyOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='pr-auto-assign' title={copy.autoAssign} hint={copy.autoAssignHint}>
          <Toggle checked={autoAssign} onChange={setAutoAssign} label={copy.autoAssign} />
        </SettingsRow>
        <SettingsRow
          settingId='pr-link-work'
          title={copy.linkWorkItems}
          hint={copy.linkWorkItemsHint}
        >
          <Toggle checked={linkWork} onChange={setLinkWork} label={copy.linkWorkItems} />
        </SettingsRow>
        <SettingsRow settingId='pr-open-in' title={copy.openIn} hint={copy.openInHint}>
          <SelectField
            aria-label={copy.openIn}
            value={openIn}
            onValueChange={setOpenIn}
            options={(['kensa', 'browser'] as const).map((value) => ({
              value,
              label: copy.openOptions[value]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={copy.uploads}>
        <SettingsRow settingId='upload-names' title={copy.uploadNames} hint={copy.uploadNamesHint}>
          <SelectField
            aria-label={copy.uploadNames}
            value={uploadNames}
            onValueChange={setUploadNames}
            options={(['off', 'generic', 'all'] as const).map((value) => ({
              value,
              label: copy.uploadNamesOptions[value]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={CONFLICT_COPY.settings.group}>
        <SettingsRow
          settingId='conflict-strategy'
          title={CONFLICT_COPY.settings.strategy}
          hint={CONFLICT_COPY.settings.strategyHint}
        >
          <SelectField
            aria-label={CONFLICT_COPY.settings.strategy}
            value={conflictStrategy}
            onValueChange={setConflictStrategy}
            options={(['merge', 'rebase'] as const).map((value) => ({
              value,
              label: CONFLICT_COPY.settings.strategyOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow
          settingId='conflict-push'
          title={CONFLICT_COPY.settings.push}
          hint={CONFLICT_COPY.settings.pushHint}
        >
          <Toggle
            checked={conflictPush}
            onChange={setConflictPush}
            label={CONFLICT_COPY.settings.push}
          />
        </SettingsRow>
        <SettingsRow
          settingId='conflict-diff3'
          title={CONFLICT_COPY.settings.diff3}
          hint={CONFLICT_COPY.settings.diff3Hint}
        >
          <Toggle
            checked={conflictDiff3}
            onChange={setConflictDiff3}
            label={CONFLICT_COPY.settings.diff3}
          />
        </SettingsRow>
        <SettingsRow
          settingId='conflict-auto-open'
          title={CONFLICT_COPY.settings.autoOpen}
          hint={CONFLICT_COPY.settings.autoOpenHint}
        >
          <Toggle
            checked={conflictAutoOpen}
            onChange={setConflictAutoOpen}
            label={CONFLICT_COPY.settings.autoOpen}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow settingId='pr-reviewers' title={copy.reviewers} hint={copy.reviewersHint} />
        {saved.length === 0 && (
          <p className='px-4 py-3 text-[13px] text-foreground-subtle'>{copy.reviewersEmpty}</p>
        )}
        {saved.map(([key, people]) => (
          <div key={key} className='flex items-center gap-3 px-4 py-2.5 text-[13px]'>
            <span className='w-64 shrink-0 truncate text-foreground-muted' title={where(key)}>
              {where(key)}
            </span>
            <span className='flex min-w-0 flex-1 flex-wrap gap-1.5'>
              {people.map((person) => (
                <span
                  key={person.id}
                  className='rounded-md bg-white/6 px-1.5 py-0.5 text-xs'
                  title={person.username}
                >
                  {person.name}
                </span>
              ))}
            </span>
            <button
              type='button'
              aria-label={`${copy.reviewersRemove} ${where(key)}`}
              onClick={() => remove(key)}
              className='grid size-6 place-items-center rounded text-foreground-subtle hover:bg-white/10 hover:text-foreground'
            >
              <FaTimes size={10} />
            </button>
          </div>
        ))}
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow title={copy.aiEnable} hint={copy.aiEnableHint}>
          <Toggle
            checked={aiOn}
            onChange={(value) => setFeatures({ ...features, prDescription: value })}
            label={copy.aiEnable}
          />
        </SettingsRow>
        <SettingsRow settingId='pr-ai-auto' title={copy.aiAuto} hint={copy.aiAutoHint}>
          <Toggle checked={auto} onChange={setAuto} label={copy.aiAuto} />
        </SettingsRow>
        <SettingsRow settingId='pr-ai-style' title={copy.aiStyle} hint={copy.aiStyleHint}>
          <SelectField
            aria-label={copy.aiStyle}
            value={style}
            onValueChange={setStyle}
            options={(['concise', 'detailed', 'template'] as const).map((value) => ({
              value,
              label: copy.aiStyleOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='pr-ai-language' title={copy.aiLanguage} hint={copy.aiLanguageHint}>
          <Input
            aria-label={copy.aiLanguage}
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            placeholder='English'
            className='w-44'
          />
        </SettingsRow>
        <SettingsRow settingId='pr-ai-test-plan' title={copy.aiTestPlan} hint={copy.aiTestPlanHint}>
          <Toggle checked={testPlan} onChange={setTestPlan} label={copy.aiTestPlan} />
        </SettingsRow>
        <SettingsRow settingId='pr-ai-no-files' title={copy.aiNoFiles} hint={copy.aiNoFilesHint}>
          <Toggle checked={noFiles} onChange={setNoFiles} label={copy.aiNoFiles} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
