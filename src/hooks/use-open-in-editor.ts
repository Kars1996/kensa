import { useCallback } from 'react';

import { commands, describeError } from '@/lib/ipc';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

import { useSetting } from './use-setting';

/** Open a repo, or one file of it, in the editor chosen in Settings. */
export function useOpenInEditor(repoId: number) {
  const [editor] = useSetting('editor');
  const [custom] = useSetting('editorCommand');
  const [atLine] = useSetting('editorOpenAtLine');
  const { showError } = useShellActions();
  return useCallback(
    (path?: string, line?: number) =>
      commands
        .openInEditor(repoId, editor, custom, path ?? null, atLine ? (line ?? null) : null)
        .catch((error: unknown) => showError(COPY.editorOpen.failed, describeError(error))),
    [repoId, editor, custom, atLine, showError]
  );
}
