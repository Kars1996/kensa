import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { useOpenSettingsPage, useSettingsPages } from '@/hooks/use-open-setting';
import { useSetting } from '@/hooks/use-setting';
import { instancesQuery, localReposQuery } from '@/lib/queries';
import type { SettingsPageId, SettingsPageInfo } from '@/lib/settings-registry';

import { COPY, PR_COPY } from '@/constants';

import { SettingsPage } from './-components/settings-page';
import { SettingsSearch } from './-components/settings-search';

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
  const [soundName] = useSetting('notifySoundName');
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

  const accounts = copy.accounts(instances.length);
  const name = profileName || instances[0]?.name || instances[0]?.username || '';
  const popups = [reviews, reReviews, replies].filter(Boolean).length;
  return {
    profile: [name ? copy.signedInAs(name) : copy.accounts(0), accounts],
    notifications: [
      copy.alertsOn(popups, 3),
      quiet ? copy.quietOn : copy.quietOff,
      copy.soundIs(settings.notifications.sounds[soundName])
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
    privacy: [copy.privacyIs(settings.privacyModes[privacy])]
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
      className='group flex min-w-0 flex-col gap-3 rounded-[14px] bg-white/[0.035] p-4 text-left ring-1 ring-white/8 transition-[background-color,box-shadow] outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-ring/60'
    >
      <span className='flex items-center gap-3'>
        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-white/6 text-foreground-muted transition-colors group-hover:text-foreground'>
          <Icon size={14} />
        </span>
        <span className='text-[14px] font-medium'>{page.title}</span>
      </span>
      <span className='text-[12.5px] leading-5 text-foreground-muted'>{page.description}</span>
      <span className='mt-auto flex flex-wrap gap-1.5'>
        {highlights.map((line) => (
          <span
            key={line}
            className='rounded-md bg-white/6 px-2 py-0.5 text-[11.5px] text-foreground-muted'
          >
            {line}
          </span>
        ))}
      </span>
    </button>
  );
}

/** The first screen of settings: every page as a card, grouped like the navigation, and a search. */
function SettingsOverview() {
  const copy = COPY.settings.overview;
  const pages = useSettingsPages();
  const open = useOpenSettingsPage();
  const highlights = useHighlights();
  // Groups keep the order of the navigation, which is the order of the page list.
  const groups = [...new Set(pages.map((page) => page.group))];
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsSearch size='large' />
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
