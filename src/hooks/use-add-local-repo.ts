import { useCallback } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { open } from '@tauri-apps/plugin-dialog';

import { commands, describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

/** Ask for a folder, add the repo that contains it, then open it. */
export function useAddLocalRepo(onError: (title: string, message: string) => void) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: async () => {
      const folder = await open({ directory: true, title: COPY.localRepo.pickTitle });
      return folder ? commands.addLocalRepo(folder) : null;
    },
    onError: (error) => onError(COPY.localRepo.errorTitle, describeError(error)),
    onSuccess: async (repo) => {
      if (!repo) return;
      await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
      await navigate({ to: '/local/$repo/changes', params: { repo: String(repo.id) } });
    }
  });
  const { mutate } = mutation;
  const addLocalRepo = useCallback(() => mutate(), [mutate]);

  return { addLocalRepo, isAdding: mutation.isPending };
}
