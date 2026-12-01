import { useState } from 'react';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { FaCheck } from 'react-icons/fa';

import { CloneDialog } from '@/components/global/clone-dialog';
import { EditorIcon } from '@/components/global/editor-icon';
import { Segmented } from '@/components/global/segmented';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSetting } from '@/hooks/use-setting';
import { hostOf, type HostKind } from '@/lib/hosts';
import { commands, type LocalRepo } from '@/lib/ipc';
import { inboxQuery, instancesQuery, localReposQuery, statusQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { SettingsPage } from './-components/settings-page';

export const Route = createFileRoute('/settings/editor')({ component: EditorPage });

const copy = COPY.settings.editor;
const checks = COPY.gitChecks.settings;

/** A titled block of the page: a heading, a line about it, then its content. */
function Section({
  title,
  hint,
  children,
  settingId
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  settingId?: string;
}) {
  return (
    <section data-setting-id={settingId} className='flex flex-col gap-3'>
      <div>
        <h2 className='text-[15px] font-semibold'>{title}</h2>
        {hint && <p className='mt-0.5 text-[13px] text-foreground-muted'>{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** A framed list of rows, in the same lighter surface the other cards use. */
function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'divide-y divide-line-subtle overflow-hidden rounded-[14px] bg-surface-1 ring-1 ring-line',
        className
      )}
    >
      {children}
    </div>
  );
}

function Row({
  title,
  hint,
  children,
  settingId
}: {
  title: string;
  hint?: string;
  children?: React.ReactNode;
  settingId?: string;
}) {
  return (
    <div data-setting-id={settingId} className='flex items-center gap-4 px-4 py-3'>
      <div className='min-w-0 flex-1'>
        <p className='text-[13.5px] font-medium'>{title}</p>
        {hint && <p className='mt-0.5 text-xs leading-4 text-foreground-subtle'>{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function FolderField({
  value,
  onChange,
  placeholder
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <>
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className='w-64 font-mono'
      />
      <Button
        variant='secondary'
        size='sm'
        onClick={() =>
          void pickFolder({ directory: true }).then((folder) => {
            if (typeof folder === 'string') onChange(folder);
          })
        }
      >
        {copy.browse}
      </Button>
    </>
  );
}

/** One row of the project table: where its clone is, and what state it is in. */
function ProjectRow({
  name,
  kind,
  repo,
  mismatch,
  onClone,
  onLocate,
  onFixRemote,
  onRemove
}: {
  name: string;
  kind: HostKind;
  repo: LocalRepo | null | undefined;
  /** The folder was chosen by hand and its remote is another address. */
  mismatch?: boolean;
  onClone?: () => void;
  onLocate?: () => void;
  onFixRemote?: () => void;
  onRemove: (id: number) => void;
}) {
  const { data: status, isError } = useQuery({
    ...statusQuery(repo?.id ?? 0),
    enabled: Boolean(repo)
  });
  const changes = status ? status.staged.length + status.unstaged.length : 0;
  return (
    <div className='grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5'>
      <span className='inline-flex items-center gap-1.5 font-mono text-[11px] text-foreground-muted'>
        <span className={cn('size-1.5 rounded-full', hostOf({ kind }).dot)} />
        {hostOf({ kind }).short}
      </span>
      <span className='truncate text-[13.5px] font-medium'>{name}</span>
      <span className='truncate font-mono text-xs text-foreground-muted'>{repo?.path ?? '—'}</span>
      <span className='truncate text-[13px]'>
        {repo === undefined ? (
          <span className='text-foreground-subtle'>…</span>
        ) : repo === null ? (
          <span className='text-foreground-muted'>{copy.notCloned}</span>
        ) : isError ? (
          <span className='text-negative'>{copy.missing}</span>
        ) : mismatch ? (
          <span className='text-warning'>{copy.mismatch}</span>
        ) : status ? (
          <span className='text-foreground-muted'>
            <span className='text-positive'>{copy.found}</span> ·{' '}
            <span className='font-mono'>{status.branch ?? copy.detached}</span> ·{' '}
            <span className={changes === 0 ? undefined : 'text-warning'}>
              {changes === 0 ? copy.clean : copy.changes(changes)}
            </span>
          </span>
        ) : (
          <span className='text-foreground-subtle'>…</span>
        )}
      </span>
      <span className='flex justify-end gap-1.5'>
        {repo && mismatch && onFixRemote && (
          <Button variant='secondary' size='sm' onClick={onFixRemote}>
            {copy.fixRemote}
          </Button>
        )}
        {repo ? (
          <Button variant='ghost' size='sm' onClick={() => onRemove(repo.id)}>
            {mismatch ? copy.unlink : copy.remove}
          </Button>
        ) : (
          <>
            {onLocate && (
              <Button variant='ghost' size='sm' onClick={onLocate}>
                {copy.locate}
              </Button>
            )}
            {onClone && (
              <Button variant='secondary' size='sm' onClick={onClone}>
                {copy.clone}
              </Button>
            )}
          </>
        )}
      </span>
    </div>
  );
}

function EditorPage() {
  const queryClient = useQueryClient();
  const { addLocalRepo } = useShellActions();
  const { data: repos = [] } = useQuery(localReposQuery);
  const { data: inbox = [] } = useQuery(inboxQuery);
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: editors = [] } = useQuery({
    queryKey: ['editors'],
    queryFn: () => commands.detectEditors(),
    staleTime: 10 * 60_000
  });
  const { data: git } = useQuery({
    queryKey: ['git-info'],
    queryFn: () => commands.getGitInfo(),
    staleTime: 10 * 60_000
  });
  const [editor, setEditor] = useSetting('editor');
  const [custom, setCustom] = useSetting('editorCommand');
  const [atLine, setAtLine] = useSetting('editorOpenAtLine');
  const [cloneDir, setCloneDir] = useSetting('cloneDirectory');
  const [method, setMethod] = useSetting('checkoutMethod');
  const [worktreeFolder, setWorktreeFolder] = useSetting('worktreeFolder');
  const [stashFirst, setStashFirst] = useSetting('stashFirst');
  const [hookTimeout, setHookTimeout] = useSetting('gitHookTimeoutSecs');
  const [skipHooks, setSkipHooks] = useSetting('gitNoVerifyDefault');
  const [checksPanel, setChecksPanel] = useSetting('gitChecksPanel');
  const [pushSound, setPushSound] = useSetting('gitPushSound');
  const remove = useMutation({
    mutationFn: (id: number) => commands.removeLocalRepo(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.localRepos })
  });

  // The projects the user has requests in, each matched to a local clone by its remote address.
  const projects = [
    ...new Map(inbox.map((row) => [`${row.instanceId}:${row.projectPath}`, row] as const)).values()
  ].slice(0, 12);
  const matches = useQueries({
    queries: projects.map((row) => {
      const instance = instances.find((item) => item.id === row.instanceId);
      const host = instance ? new URL(instance.baseUrl).host : '';
      return {
        queryKey: ['local-match', host, row.projectPath],
        queryFn: () => commands.matchLocalRepo(host, row.projectPath),
        enabled: host !== '',
        staleTime: 60_000
      };
    })
  });
  const [links, setLinks] = useSetting('projectRepoLinks');
  const [cloning, setCloning] = useState<string | null>(null);
  const projectKey = (row: (typeof projects)[number]) => `${row.instanceId}:${row.projectPath}`;
  /** The address to clone a project from, and to give its remote. */
  const urlOf = (row: (typeof projects)[number]) => {
    const instance = instances.find((item) => item.id === row.instanceId);
    if (instance?.kind === 'github') return `https://github.com/${row.projectPath}.git`;
    if (instance?.kind === 'azure') {
      // An Azure repository is written project/repository.
      const [project = '', ...rest] = row.projectPath.split('/');
      return `${instance.baseUrl}/${encodeURIComponent(project)}/_git/${encodeURIComponent(rest.join('/') || project)}`;
    }
    return `${instance?.baseUrl ?? ''}/${row.projectPath}.git`;
  };
  // A clone found by its remote wins. Otherwise the folder the user pointed at, if it is still known.
  const resolved = projects.map((row, index) => {
    const auto = matches[index]?.data ?? null;
    const linked = repos.find((repo) => repo.id === links[projectKey(row)]) ?? null;
    return {
      pending: matches[index]?.isPending ?? true,
      repo: auto ?? linked,
      mismatch: auto === null && linked !== null
    };
  });
  const shownIds = new Set(resolved.flatMap((item) => (item.repo ? [item.repo.id] : [])));
  const others = repos.filter((repo) => !shownIds.has(repo.id));
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
    void queryClient.invalidateQueries({ queryKey: ['local-match'] });
    void queryClient.invalidateQueries({ queryKey: ['repo-web-url'] });
  };
  /** Point at a folder the user already has, when the clone is somewhere Kensa did not look. */
  const locate = async (row: (typeof projects)[number]) => {
    const folder = await pickFolder({ directory: true });
    if (typeof folder !== 'string') return;
    const added = await commands.addLocalRepo(folder);
    setLinks({ ...links, [projectKey(row)]: added.id });
    refresh();
  };
  const fixRemote = async (row: (typeof projects)[number], repoId: number) => {
    await commands.setRemoteUrl(repoId, urlOf(row));
    refresh();
  };

  const editorRows: Array<{ id: 'code' | 'cursor' | 'zed' | 'custom'; initials: string }> = [
    { id: 'zed', initials: 'Z' },
    { id: 'code', initials: 'VC' },
    { id: 'cursor', initials: 'C' },
    { id: 'custom', initials: '>_' }
  ];

  return (
    <SettingsPage
      title={copy.title}
      description={copy.description}
      actions={
        <Button variant='secondary' size='sm' onClick={addLocalRepo}>
          {COPY.localRepo.add}
        </Button>
      }
    >
      <Section settingId='editor-choice' title={copy.openIn} hint={copy.openInHint}>
        <Frame>
          {editorRows.map((row) => {
            const info = editors.find((item) => item.id === row.id);
            const chosen = editor === row.id;
            return (
              <button
                key={row.id}
                type='button'
                role='radio'
                aria-checked={chosen}
                onClick={() => setEditor(row.id)}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-1',
                  chosen && 'bg-surface-1'
                )}
              >
                <span className='grid size-8 place-items-center rounded-lg bg-surface-2 text-xs font-semibold text-foreground-muted'>
                  <EditorIcon editor={row.id === 'code' ? 'vscode' : row.id} size={18} />
                  {row.id === 'custom' && row.initials}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block text-[13.5px] font-medium'>
                    {row.id === 'custom' ? copy.custom : COPY.editorOpen.names[row.id]}
                  </span>
                  <span className='block text-xs text-foreground-subtle'>
                    {row.id === 'custom'
                      ? copy.customHint
                      : info?.installed
                        ? copy.detected(info.version ?? '')
                        : copy.notInstalled}
                  </span>
                </span>
                {chosen && <FaCheck size={12} className='text-positive' />}
              </button>
            );
          })}
          {editor === 'custom' && (
            <Row settingId='editor-command' title={copy.command} hint={copy.commandHint}>
              <Input
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                placeholder='subl {path}:{line}'
                className='w-64 font-mono'
              />
            </Row>
          )}
          <Row settingId='editor-at-line' title={copy.atLine} hint={copy.atLineHint}>
            <Toggle checked={atLine} onChange={setAtLine} label={copy.atLine} />
          </Row>
        </Frame>
      </Section>

      <Section title={checks.title} hint={checks.hint}>
        <Frame>
          <Row title={checks.timeout} hint={checks.timeoutHint}>
            <Input
              type='number'
              min={0}
              value={Math.round(hookTimeout / 60)}
              onChange={(event) =>
                setHookTimeout(Math.max(0, Math.round(Number(event.target.value) || 0)) * 60)
              }
              className='w-20 text-right'
            />
            <span className='text-xs text-foreground-subtle'>{checks.minutes}</span>
          </Row>
          <Row title={checks.panel} hint={checks.panelHint}>
            <Segmented
              value={checksPanel}
              onChange={setChecksPanel}
              options={[
                { value: 'always', label: checks.always },
                { value: 'failure', label: checks.failure }
              ]}
            />
          </Row>
          <Row settingId='git-push-sound' title={checks.pushSound} hint={checks.pushSoundHint}>
            <Segmented
              value={pushSound}
              onChange={setPushSound}
              options={[
                { value: 'off', label: checks.soundOff },
                { value: 'checks', label: checks.soundChecks },
                { value: 'always', label: checks.soundAlways }
              ]}
            />
          </Row>
          <Row title={checks.noVerify} hint={checks.noVerifyHint}>
            <Toggle checked={skipHooks} onChange={setSkipHooks} label={checks.noVerify} />
          </Row>
        </Frame>
      </Section>

      <Section settingId='repo-links' title={copy.repos} hint={copy.reposHint}>
        <Frame>
          <Row settingId='clone-folder' title={copy.cloneFolder} hint={copy.cloneFolderHint}>
            <FolderField
              value={cloneDir}
              onChange={setCloneDir}
              placeholder={copy.cloneFolderPlaceholder}
            />
          </Row>
          <div className='grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] gap-3 px-4 py-2 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
            <span />
            <span>{copy.columns.project}</span>
            <span>{copy.columns.path}</span>
            <span>{copy.columns.status}</span>
            <span className='w-14' />
          </div>
          {projects.map((row, index) => {
            const instance = instances.find((item) => item.id === row.instanceId);
            const state = resolved[index];
            return (
              <ProjectRow
                key={projectKey(row)}
                name={row.projectPath}
                kind={hostOf(instance).kind}
                repo={state?.pending ? undefined : (state?.repo ?? null)}
                mismatch={state?.mismatch}
                onClone={() => setCloning(urlOf(row))}
                onLocate={() => void locate(row)}
                onFixRemote={() => state?.repo && void fixRemote(row, state.repo.id)}
                onRemove={(id) => {
                  if (state?.mismatch) {
                    const next = { ...links };
                    delete next[projectKey(row)];
                    setLinks(next);
                  } else {
                    remove.mutate(id);
                  }
                }}
              />
            );
          })}
          {others.map((repo) => (
            <ProjectRow
              key={repo.id}
              name={repo.name}
              kind='gitlab'
              repo={repo}
              onClone={addLocalRepo}
              onRemove={(id) => remove.mutate(id)}
            />
          ))}
          {projects.length === 0 && others.length === 0 && (
            <p className='px-4 py-5 text-[13px] text-foreground-subtle'>{copy.noRepos}</p>
          )}
        </Frame>
      </Section>

      <CloneDialog
        open={cloning !== null}
        onOpenChange={(open) => !open && setCloning(null)}
        initialUrl={cloning ?? undefined}
      />
      <Section title={copy.checkout} hint={copy.checkoutHint}>
        <Frame>
          <Row settingId='checkout-method' title={copy.checkoutWith} hint={copy.worktreeHint}>
            <Segmented
              value={method}
              onChange={setMethod}
              options={[
                { value: 'switch', label: copy.switchBranch },
                { value: 'worktree', label: copy.newWorktree }
              ]}
            />
          </Row>
          {method === 'worktree' && (
            <Row
              settingId='worktree-folder'
              title={copy.worktreeFolder}
              hint={copy.worktreeFolderHint}
            >
              <FolderField
                value={worktreeFolder}
                onChange={setWorktreeFolder}
                placeholder={copy.worktreePlaceholder}
              />
            </Row>
          )}
          <Row settingId='stash-first' title={copy.stashFirst} hint={copy.stashFirstHint}>
            <Toggle checked={stashFirst} onChange={setStashFirst} label={copy.stashFirst} />
          </Row>
          <Row title={copy.git} hint={git?.path ?? copy.gitMissing}>
            <span className='font-mono text-xs text-foreground-muted'>{git?.version ?? '—'}</span>
          </Row>
        </Frame>
      </Section>
    </SettingsPage>
  );
}
