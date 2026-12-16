import { useCallback, useMemo } from 'react';

import { useQueries, useQueryClient } from '@tanstack/react-query';

import { fileAnchor } from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { toast } from '@/components/global/toaster';
import { useConflictRepo } from '@/hooks/use-conflicts';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useSetting } from '@/hooks/use-setting';
import { fileNameOf } from '@/lib/paths';
import type { LspHover, LspLocation, LspSettings, LspStatus } from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

import { LSP_COPY } from '@/constants';

/** A status stays good for this long. A server that was installed meanwhile shows up after it. */
const STATUS_STALE_MS = 30_000;

/** Everything the diff needs to ask a language server about the files of one request. */
export type LspBinding = {
  /** The status of the chip: the best one across the files shown. */
  status: LspStatus | null;
  /** Hover and go to definition work on this file. */
  canAsk: (path: string) => Promise<boolean>;
  hover: (path: string, line: number, character: number) => Promise<LspHover | null>;
  references: (path: string, line: number, character: number) => Promise<LspLocation[]>;
  /** Jump to the definition of the symbol at a position. */
  goToDefinition: (path: string, line: number, character: number) => Promise<void>;
  /** Jump to a place, in the diff when its file is part of it, else in the editor. */
  open: (location: LspLocation) => void;
  /** The server may read a clone that is at another commit. */
  approximate: boolean;
};

type Options = {
  instanceId: number;
  projectId: number;
  projectPath: string;
  /** The commit whose files the diff shows. */
  gitRef: string;
  /** The group name that the diff uses in element ids. */
  group: string;
  /** The paths in the diff, in order. */
  paths: string[];
};

/** Settings the core needs with every question: which servers are off, and the user's own. */
export function useLspSettings(): LspSettings {
  const [enabled] = useSetting('lspEnabled');
  const [disabled] = useSetting('lspDisabled');
  const [custom] = useSetting('lspCustom');
  return useMemo(() => ({ enabled, disabled, custom }), [enabled, disabled, custom]);
}

function extensionOf(path: string) {
  const name = fileNameOf(path, path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** One file for each kind of file in the diff, so the chip speaks for all of them. */
function sampleOf(paths: string[]) {
  const seen = new Set<string>();
  const sample: string[] = [];
  for (const path of paths) {
    const extension = extensionOf(path);
    if (extension === '' || seen.has(extension)) continue;
    seen.add(extension);
    sample.push(path);
    if (sample.length >= 6) break;
  }
  return sample;
}

const RANK: Record<LspStatus['state'], number> = {
  ready: 0,
  approximate: 1,
  failed: 2,
  notInstalled: 3,
  noClone: 4,
  disabled: 5,
  noLanguage: 6
};

/** Ask language servers about the files of a request, through the local clone of its project. */
export function useLsp({ instanceId, projectId, projectPath, gitRef, group, paths }: Options) {
  const settings = useLspSettings();
  const { repo } = useConflictRepo(instanceId, projectPath);
  const repoId = repo?.id ?? null;
  const queryClient = useQueryClient();
  const openInEditor = useOpenInEditor(repoId ?? 0);
  const inDiff = useMemo(() => new Set(paths), [paths]);
  const active = gitRef !== '' && projectPath !== '';

  const targetOf = useCallback(
    (path: string) => ({ instanceId, projectId, repoId, gitRef, path, settings }),
    [instanceId, projectId, repoId, gitRef, settings]
  );
  const statusQuery = useCallback(
    (path: string) => ({
      queryKey: [...queryKeys.lspStatus(repoId, gitRef, path), settings],
      queryFn: () => commands.lspStatus(targetOf(path)),
      staleTime: STATUS_STALE_MS,
      retry: false
    }),
    [repoId, gitRef, settings, targetOf]
  );

  const sample = useMemo(() => sampleOf(paths), [paths]);
  const samples = useQueries({
    queries: sample.map((path) => ({ ...statusQuery(path), enabled: active }))
  });
  const status = useMemo(() => {
    const found = samples
      .map((query) => query.data)
      .filter((data): data is LspStatus => data !== undefined && data.state !== 'noLanguage');
    found.sort((a, b) => RANK[a.state] - RANK[b.state]);
    return found[0] ?? null;
  }, [samples]);

  const canAsk = useCallback(
    async (path: string) => {
      if (!active) return false;
      const found = await queryClient.fetchQuery(statusQuery(path));
      return found.state === 'ready' || found.state === 'approximate';
    },
    [active, queryClient, statusQuery]
  );

  const hover = useCallback(
    (path: string, line: number, character: number) =>
      commands.lspHover(targetOf(path), line, character),
    [targetOf]
  );
  const references = useCallback(
    (path: string, line: number, character: number) =>
      commands.lspReferences(targetOf(path), line, character),
    [targetOf]
  );

  const open = useCallback(
    (location: LspLocation) => {
      const line = location.line + 1;
      if (location.relative && inDiff.has(location.relative)) {
        const id = fileAnchor(group, location.relative);
        scrollToFile(id);
        scrollToLine(id, line);
        return;
      }
      // A file outside the diff, or outside the clone, opens in the editor.
      void openInEditor(location.relative ?? location.path, line);
      toast(LSP_COPY.jump.outside(location.relative ?? location.path));
    },
    [group, inDiff, openInEditor]
  );

  const goToDefinition = useCallback(
    async (path: string, line: number, character: number) => {
      try {
        const found = await commands.lspDefinition(targetOf(path), line, character);
        const first = found[0];
        if (!first) {
          toast(LSP_COPY.jump.none);
          return;
        }
        open(first);
      } catch (error) {
        toast(describeError(error), { tone: 'error' });
      }
    },
    [open, targetOf]
  );

  return useMemo<LspBinding>(
    () => ({
      status,
      canAsk,
      hover,
      references,
      goToDefinition,
      open,
      approximate: status?.state === 'approximate'
    }),
    [status, canAsk, hover, references, goToDefinition, open]
  );
}

/** After the file is in view, bring one of its lines to the middle. The diff draws lazily, so retry. */
function scrollToLine(sectionId: string, line: number) {
  let tries = 0;
  const attempt = () => {
    tries += 1;
    const section = document.getElementById(sectionId);
    const roots = section
      ? Array.from(section.querySelectorAll('*'))
          .map((element) => element.shadowRoot)
          .filter((root): root is ShadowRoot => root !== null)
      : [];
    for (const root of roots) {
      const row = root.querySelector(
        `[data-line="${line}"]:not([data-line-type="change-deletion"])`
      );
      if (row) {
        row.scrollIntoView({ block: 'center' });
        return;
      }
    }
    if (tries < 12) setTimeout(attempt, 150);
  };
  setTimeout(attempt, 200);
}
