import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import {
  useOpenSetting,
  useOpenSettingsPage,
  useSettingEntries,
  useSettingsPages
} from '@/hooks/use-open-setting';
import { useSetting } from '@/hooks/use-setting';
import { instancesQuery, localReposQuery, settingsQuery } from '@/lib/queries';
import { recentIds } from '@/lib/settings-recent';
import {
  SETTINGS_PAGE_BY_ID,
  type SettingEntry,
  type SettingsPageId,
  type SettingsPageInfo
} from '@/lib/settings-registry';
import { describeValue, readEntry } from '@/lib/settings-values';

import { COPY, LSP_COPY, PERSONAL_COPY, PR_COPY, S3_COPY } from '@/constants';

import { SettingsPage } from './-components/settings-page';

export const Route = createFileRoute('/settings/')({ component: SettingsOverview });

/** A few settings or states of each page, so a card says more than its name. */
function useHighlights(): Record<SettingsPageId, string[]> {
  const copy = COPY.settings.overview;
  const settings = COPY.settings;
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: repos = [] } = useQuery(localReposQuery);
  const [profileName] = useSetting('profileName');
  const [reviews] = useSetting('notifyReviewRequests');
  const [reReviews] = useSetting('notifyReReviews');
  const [replies] = useSetting('notifyReplies');
  const [quiet] = useSetting('quietHours');
  const [soundVolume] = useSetting('soundVolume');
  const [preset] = useSetting('shortcutPreset');
  const [overrides] = useSetting('shortcutOverrides');
  const [diffStyle] = useSetting('diffStyle');
  const [theme] = useSetting('theme');
  const [fontSize] = useSetting('diffFontSize');
  const [rules] = useSetting('flagRules');
  const [fileCategories] = useSetting('fileCategories');
  const [behavior] = useSetting('categoryBehavior');
  const [aiEnabled] = useSetting('aiEnabled');
  const [provider] = useSetting('aiProvider');
  const [editor] = useSetting('editor');
  const [checkout] = useSetting('checkoutMethod');
  const [closeToTray] = useSetting('closeToTray');
  const [autoUpdate] = useSetting('autoUpdate');
  const [privacy] = useSetting('privacyMode');
  const [prStrategy] = useSetting('prTargetStrategy');
  const [prDraft] = useSetting('prDraftDefault');
  const [scale] = useSetting('uiScale');
  const [density] = useSetting('density');
  const [dateFormat] = useSetting('dateFormat');
  const [confirmDelete] = useSetting('issuesConfirmDelete');
  const [openAs] = useSetting('issuesOpenAs');
  const [notesRequests] = useSetting('personalOnRequests');
  const [notesIssues] = useSetting('personalOnIssues');
  const [notesBranches] = useSetting('personalOnBranches');
  const notesOn = notesRequests || notesIssues || notesBranches;
  const [ownBucket] = useSetting('uploadsS3');
  const [lspOn] = useSetting('lspEnabled');

  const accounts = copy.accounts(instances.length);
  const name = profileName || instances[0]?.name || instances[0]?.username || '';
  const popups = [reviews, reReviews, replies].filter(Boolean).length;
  return {
    profile: [name ? copy.signedInAs(name) : copy.accounts(0), accounts],
    notifications: [
      copy.alertsOn(popups, 3),
      quiet ? copy.quietOn : copy.quietOff,
      copy.soundIs(soundVolume)
    ],
    keyboard: [
      copy.presetIs(settings.keyboard.presets[preset]),
      copy.customShortcuts(Object.keys(overrides).length)
    ],
    diff: [
      copy.layoutIs(settings.diff[diffStyle]),
      copy.themeIs(settings.diff.themes[theme]),
      copy.fontIs(fontSize)
    ],
    flags: [copy.rulesOn(rules.filter((rule) => rule.enabled).length, rules.length)],
    categories: [
      copy.categoryCount(fileCategories.length),
      copy.hiddenCount(Object.values(behavior).filter((value) => value === 'hide').length)
    ],
    ai: [aiEnabled ? copy.aiOn(settings.ai.providers[provider]) : copy.aiOff],
    pullRequests: [
      PR_COPY.settings.targetOptions[prStrategy],
      prDraft ? PR_COPY.settings.draftsOn : PR_COPY.settings.draftsOff
    ],
    issues: [
      settings.issues.openAsOptions[openAs],
      confirmDelete ? settings.issues.confirmDelete : settings.issues.noConfirmDelete
    ],
    editor: [
      copy.editorIs(editor === 'custom' ? settings.editor.custom : COPY.editorOpen.names[editor]),
      copy.checkoutIs(
        checkout === 'worktree' ? settings.editor.newWorktree : settings.editor.switchBranch
      ),
      copy.repoCount(repos.length)
    ],
    connections: [accounts],
    general: [
      copy.updatesIs(autoUpdate),
      copy.trayIs(closeToTray),
      copy.versionIs(__APP_VERSION__)
    ],
    privacy: [copy.privacyIs(settings.privacyModes[privacy])],
    appearance: [
      copy.scaleIs(scale),
      settings.appearance.densities[density],
      settings.appearance.dateFormats[dateFormat]
    ],
    notes: [notesOn ? PERSONAL_COPY.settings.onShort : PERSONAL_COPY.settings.offShort],
    uploads: [ownBucket ? S3_COPY.settings.onShort : S3_COPY.settings.offShort],
    languageServers: [lspOn ? LSP_COPY.settings.summaryOn : LSP_COPY.settings.summaryOff]
  };
}

function PageCard({
  page,
  highlights,
  onOpen
}: {
  page: SettingsPageInfo;
  highlights: string[];
  onOpen: () => void;
}) {
  const Icon = page.icon;
  return (
    <button
      type='button'
      onClick={onOpen}
      className='group flex min-w-0 flex-col gap-3 rounded-[14px] bg-surface-1 p-4 text-left ring-1 ring-line transition-[background-color,box-shadow] outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring/60'
    >
      <span className='flex items-center gap-3'>
        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-foreground-muted transition-colors group-hover:text-foreground'>
          <Icon size={14} />
        </span>
        <span className='text-[14px] font-medium'>{page.title}</span>
      </span>
      <span className='text-[12.5px] leading-5 text-foreground-muted'>{page.description}</span>
      <span className='mt-auto flex flex-wrap gap-1.5'>
        {highlights.map((line) => (
          <span
            key={line}
            className='rounded-md bg-surface-2 px-2 py-0.5 text-[11.5px] text-foreground-muted'
          >
            {line}
          </span>
        ))}
      </span>
    </button>
  );
}

/** A few settings to start from. An id that this build does not have is left out. */
const SUGGESTED = ['theme', 'privacy-mode', 'ui-scale', 'density', 'notify-review-desktop'];

/** A plain list of settings: the name, where it lives and its value. A click opens the setting. */
function SettingList({
  title,
  entries,
  empty
}: {
  title: string;
  entries: SettingEntry[];
  empty?: string;
}) {
  const { data: saved } = useQuery(settingsQuery);
  const openSetting = useOpenSetting();
  return (
    <section className='flex flex-col gap-3'>
      <h2 className='text-xs font-medium text-foreground-subtle'>{title}</h2>
      {entries.length === 0 ? (
        <p className='text-[12.5px] text-foreground-subtle'>{empty}</p>
      ) : (
        <ul className='surface-card divide-y divide-line-subtle overflow-hidden rounded-[14px]'>
          {entries.map((entry) => {
            const page = SETTINGS_PAGE_BY_ID.get(entry.page);
            const value =
              entry.control.kind === 'action' ? '' : describeValue(entry, readEntry(saved, entry));
            return (
              <li key={entry.id}>
                <button
                  type='button'
                  onClick={() => openSetting(entry)}
                  className='flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors outline-none hover:bg-surface-2 focus-visible:bg-surface-2'
                >
                  <span className='min-w-0 flex-1 truncate text-[13px]'>{entry.title}</span>
                  <span className='shrink-0 text-xs text-foreground-subtle'>{page?.title}</span>
                  {value && (
                    <span className='max-w-40 shrink-0 truncate rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
                      {value}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The first screen of settings: what changed last, a few starting points, and every page as a card. */
function SettingsOverview() {
  const copy = COPY.settings.overview;
  const pages = useSettingsPages();
  const entries = useSettingEntries();
  const open = useOpenSettingsPage();
  const highlights = useHighlights();
  const { data: saved } = useQuery(settingsQuery);
  const recent = recentIds(saved)
    .map((id) => entries.find((entry) => entry.id === id))
    .filter((entry): entry is SettingEntry => entry !== undefined)
    .slice(0, 5);
  const shown = new Set(recent.map((entry) => entry.id));
  const suggested = SUGGESTED.map((id) => entries.find((entry) => entry.id === id)).filter(
    (entry): entry is SettingEntry => entry !== undefined && !shown.has(entry.id)
  );
  // Groups keep the order of the navigation, which is the order of the page list.
  const groups = [...new Set(pages.map((page) => page.group))];
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingList title={copy.recent} entries={recent} empty={copy.noRecent} />
      <SettingList title={copy.suggested} entries={suggested.slice(0, 5)} />
      {groups.map((group) => (
        <section key={group} className='flex flex-col gap-3'>
          <h2 className='text-xs font-medium text-foreground-subtle'>{group}</h2>
          <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
            {pages
              .filter((page) => page.group === group)
              .map((page) => (
                <PageCard
                  key={page.id}
                  page={page}
                  highlights={highlights[page.id]}
                  onOpen={() => open(page)}
                />
              ))}
          </div>
        </section>
      ))}
    </SettingsPage>
  );
}
