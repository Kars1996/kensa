import { useCallback, useMemo } from 'react';

import { useQueries, useQueryClient } from '@tanstack/react-query';

import { fileAnchor } from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { toast } from '@/components/global/toaster';
import { useConflictRepo } from '@/hooks/use-conflicts';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useSetting } from '@/hooks/use-setting';
import type {
  LspHover,
  LspLocation,
  LspSettings,
  LspSignatureHelp,
  LspStatus
} from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import { fileNameOf } from '@/lib/paths';
import { queryKeys } from '@/lib/query-keys';

import { LSP_COPY } from '@/constants';

/** A status stays good for this long. A server that was installed meanwhile shows up after it. */
const STATUS_STALE_MS = 30_000;

/** Everything a diff needs to ask a language server about the files it shows. */
export type LspBinding = {
  /** The status of the chip: the best one across the files shown. */
  status: LspStatus | null;
  /** Some file of the diff has a server that can answer. */
  usable: boolean;
  repoId: number | null;
  gitRef: string;
  /** Hover and go to definition work on this file. */
  canAsk: (path: string) => Promise<boolean>;
  hover: (path: string, line: number, character: number) => Promise<LspHover | null>;
  /** The call around a position, with its parameter docs. */
  signatureHelp: (
    path: string,
    line: number,
    character: number
  ) => Promise<LspSignatureHelp | null>;
  references: (path: string, line: number, character: number) => Promise<LspLocation[]>;
  /** Jump to the definition of the symbol at a position. */
  goToDefinition: (path: string, line: number, character: number) => Promise<void>;
  /** Jump to a place, in the diff when its file is part of it, else in the editor. */
  open: (location: LspLocation) => void;
  /** The server may read a clone that is at another commit. */
  approximate: boolean;
};

/** Where the diff comes from: a request on a host, or a local clone. */
export type LspSource =
  | { kind: 'request'; instanceId: number; projectId: number; projectPath: string }
  | { kind: 'local'; repoId: number };

type Options = {
  source: LspSource;
  /** The commit whose files the diff shows, or `HEAD`, `INDEX` or `WORKTREE` in a local clone. */
  gitRef: string;
  /** The group name that the diff uses in element ids. */
  group: string;
  /** The files in the diff, in order. */
  files: readonly { name: string }[];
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

/**
 * Ask language servers about the files of a diff, through the local clone of its project. Every
 * view that shows a diff passes the result to `PatchView`.
 */
export function useLsp({ source, gitRef, group, files }: Options) {
  const settings = useLspSettings();
  const request = source.kind === 'request' ? source : null;
  const projectPath = request?.projectPath ?? '';
  const { repo } = useConflictRepo(request?.instanceId ?? 0, projectPath);
  const repoId = source.kind === 'local' ? source.repoId : (repo?.id ?? null);
  const instanceId = request?.instanceId ?? null;
  const projectId = request?.projectId ?? null;
  const queryClient = useQueryClient();
  const openInEditor = useOpenInEditor(repoId ?? 0);
  const paths = useMemo(() => files.map((file) => file.name), [files]);
  const inDiff = useMemo(() => new Set(paths), [paths]);
  const active = gitRef !== '' && (request === null || projectPath !== '');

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
  const signatureHelp = useCallback(
    (path: string, line: number, character: number) =>
      commands.lspSignatureHelp(targetOf(path), line, character),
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
      usable: status?.state === 'ready' || status?.state === 'approximate',
      repoId,
      gitRef,
      canAsk,
      hover,
      signatureHelp,
      references,
      goToDefinition,
      open,
      approximate: status?.state === 'approximate'
    }),
    [status, repoId, gitRef, canAsk, hover, signatureHelp, references, goToDefinition, open]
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
