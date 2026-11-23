import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { open as pickFolder } from '@tauri-apps/plugin-dialog';

import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';
import { statusQuery } from '@/lib/queries';
import { localReposQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/editor')({ component: EditorPage });

/** The branch a repo is on and whether it has changes. A folder that is gone says so. */
function RepoState({ repoId }: { repoId: number }) {
  const { data: status, isError, isPending } = useQuery(statusQuery(repoId));
  const copy = COPY.settings.editor;
  if (isPending) return <span className='text-xs text-foreground-subtle'>…</span>;
  if (isError) return <span className='text-xs text-negative'>{copy.missing}</span>;
  const changes = status.staged.length + status.unstaged.length;
  return (
    <span className='flex items-center gap-2 text-xs text-foreground-muted'>
      <span className='font-mono'>{status.branch ?? copy.detached}</span>
      <span className={changes === 0 ? 'text-positive' : 'text-warning'}>
        {changes === 0 ? copy.clean : copy.changes(changes)}
      </span>
    </span>
  );
}

function EditorPage() {
  const copy = COPY.settings.editor;
  const queryClient = useQueryClient();
  const { addLocalRepo } = useShellActions();
  const { data: repos = [] } = useQuery(localReposQuery);
  const [editor, setEditor] = useSetting('editor');
  const [custom, setCustom] = useSetting('editorCommand');
  const [atLine, setAtLine] = useSetting('editorOpenAtLine');
  const [cloneDir, setCloneDir] = useSetting('cloneDirectory');
  const remove = useMutation({
    mutationFn: (id: number) => commands.removeLocalRepo(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.localRepos })
  });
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
      <SettingsGroup>
        <SettingsRow title={copy.openIn} hint={copy.openInHint}>
          <SelectField
            aria-label={copy.openIn}
            value={editor}
            onValueChange={setEditor}
            options={(['code', 'cursor', 'zed', 'custom'] as const).map((id) => ({
              value: id,
              label: id === 'custom' ? copy.custom : COPY.editorOpen.names[id]
            }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.atLine} hint={copy.atLineHint}>
          <Toggle checked={atLine} onChange={setAtLine} label={copy.atLine} />
        </SettingsRow>
        <SettingsRow title={copy.cloneFolder} hint={copy.cloneFolderHint}>
          <Input
            value={cloneDir}
            onChange={(event) => setCloneDir(event.target.value)}
            placeholder={copy.cloneFolderPlaceholder}
            className='w-64 font-mono'
          />
          <Button
            variant='secondary'
            size='sm'
            onClick={() =>
              void pickFolder({ directory: true }).then((folder) => {
                if (typeof folder === 'string') setCloneDir(folder);
              })
            }
          >
            {copy.browse}
          </Button>
        </SettingsRow>
        {editor === 'custom' && (
          <SettingsRow title={copy.command} hint={copy.commandHint}>
            <Input
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder='subl {path}:{line}'
              className='w-64 font-mono'
            />
          </SettingsRow>
        )}
      </SettingsGroup>
      <div>
        <p className='text-[13px] font-medium'>{copy.repos}</p>
        <p className='mt-0.5 mb-3 text-xs text-foreground-subtle'>{copy.reposHint}</p>
        {repos.length === 0 ? (
          <p className='text-[13px] text-foreground-subtle'>{copy.noRepos}</p>
        ) : (
          <SettingsGroup>
            {repos.map((repo) => (
              <SettingsRow key={repo.id} title={repo.name} hint={repo.path}>
                <RepoState repoId={repo.id} />
                <Button variant='ghost' size='sm' onClick={() => remove.mutate(repo.id)}>
                  {copy.remove}
                </Button>
              </SettingsRow>
            ))}
          </SettingsGroup>
        )}
      </div>
    </SettingsPage>
  );
}
