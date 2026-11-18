import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';
import { localReposQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/editor')({ component: EditorPage });

function EditorPage() {
  const copy = COPY.settings.editor;
  const queryClient = useQueryClient();
  const { addLocalRepo } = useShellActions();
  const { data: repos = [] } = useQuery(localReposQuery);
  const [editor, setEditor] = useSetting('editor');
  const [custom, setCustom] = useSetting('editorCommand');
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
