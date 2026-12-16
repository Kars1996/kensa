import { useMemo, useState } from 'react';

import {
  fileSignature,
  fileStats,
  patchTotals,
  filterPatch,
  ignoreWhitespaceChanges
} from '@/components/diff/patch-stats';
import { useSetting } from '@/hooks/use-setting';
import { categoryOf, evaluateFlags, statKind, summarizePatch } from '@/lib/flags';
import { mrKeyOf } from '@/lib/keys';
import { useShortcuts } from '@/lib/shortcuts';
import { isInStatView, useStatView } from '@/lib/stat-view';

import { COPY } from '@/constants';
import type { FlagSeverity } from '@/constants/flags';

import { type FileFilter } from '../-components/file-filter';
import type { ChangesPatchState } from './use-changes-patch';

export function useChangesFiles({
  instanceId,
  projectId,
  iid,
  patch,
  discussions,
  files
}: {
  instanceId: number;
  projectId: number;
  iid: number;
  patch: ChangesPatchState['patch'];
  discussions: ChangesPatchState['discussions'];
  files: ChangesPatchState['files'];
}) {
  // A file marked as viewed is remembered with a signature of its changes.
  const [viewedAll, setViewedAll] = useSetting('viewedFiles');
  const mrKey = mrKeyOf({ instanceId, projectId, iid });
  const viewed = viewedAll[mrKey] ?? {};
  // A file's signature changes only when its own hunks do, so a push that leaves a file alone
  // keeps it viewed.
  const signatures = new Map(files.map((file) => [file.name, fileSignature(file)]));
  const [viewedPolicy] = useSetting('viewedPolicy');
  const isViewed = (path: string) =>
    signatures.has(path) &&
    (viewedPolicy === 'keep' ? path in viewed : viewed[path] === signatures.get(path));
  const markViewed = (paths: string[]) => {
    const next = { ...viewed };
    for (const path of paths) next[path] = signatures.get(path) ?? '';
    setViewedAll({ ...viewedAll, [mrKey]: next });
  };
  const toggleViewed = (path: string) => {
    const next = { ...viewed };
    if (isViewed(path)) delete next[path];
    else next[path] = signatures.get(path) ?? '';
    setViewedAll({ ...viewedAll, [mrKey]: next });
  };
  const viewedCount = files.filter((file) => isViewed(file.name)).length;
  const [flagRules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  const [behavior] = useSetting('categoryBehavior');
  const [flaggedFirst] = useSetting('flaggedFirst');
  const [collapseLong] = useSetting('collapseLong');
  const [openSince] = useSetting('openSinceReview');
  const behaviorOf = (path: string) => behavior[categoryOf(categories, path)?.id ?? ''] ?? 'show';
  // The rules this change trips, by file, so the list can mark the files that tripped them.
  const flagsByFile = useMemo(() => {
    const map = new Map<
      string,
      Array<{ id: string; name: string; severity: FlagSeverity; detail: string }>
    >();
    if (!patch) return map;
    for (const flag of evaluateFlags(flagRules, categories, summarizePatch(patch))) {
      for (const path of flag.files) {
        const list = map.get(path) ?? [];
        list.push({
          id: flag.rule.id,
          name: flag.rule.name,
          severity: flag.rule.severity,
          detail:
            flag.rule.kind === 'paths'
              ? COPY.mr.overview.matches(flag.rule.patterns.join(', '))
              : COPY.mr.overview.overLines(flag.rule.threshold)
        });
        map.set(path, list);
      }
    }
    return map;
  }, [patch, flagRules, categories]);
  const totals = patchTotals(files);
  // Files the user hid from this review, and the quick filter above the list.
  const [hiddenAll, setHiddenAll] = useSetting('hiddenFiles');
  const hidden = useMemo(() => new Set(hiddenAll[mrKey] ?? []), [hiddenAll, mrKey]);
  const toggleHidden = (path: string) => {
    const next = new Set(hidden);
    if (!next.delete(path)) next.add(path);
    setHiddenAll({ ...hiddenAll, [mrKey]: [...next] });
  };
  const [filter, setFilter] = useState<FileFilter>('all');
  const [query, setQuery] = useState('');
  // The files that have a thread on them, for the "only files with threads" filter.
  const threadFiles = new Set(
    discussions.flatMap((discussion) => {
      const position = discussion.notes[0]?.position;
      const path = position?.newPath || position?.oldPath;
      return path ? [path] : [];
    })
  );
  const matchesFilter = (path: string) =>
    filter === 'all'
      ? behaviorOf(path) !== 'hide'
      : filter === 'flagged'
        ? flagsByFile.has(path)
        : filter === 'unviewed'
          ? !isViewed(path)
          : filter === 'threads'
            ? threadFiles.has(path)
            : categoryOf(categories, path)?.id === filter;
  // The line count in the header can also narrow the list, when the user turns that on.
  const statView = useStatView(mrKey);
  const [statFilters] = useSetting('statFiltersChanges');
  const inStat = (path: string) =>
    !statFilters || isInStatView(statView, statKind(categories, path));
  const inFilter = (path: string) =>
    matchesFilter(path) && inStat(path) && path.toLowerCase().includes(query.trim().toLowerCase());
  const countIn = (id: string) =>
    files.filter((file) => categoryOf(categories, file.name)?.id === id).length;
  const counts: Record<FileFilter, number> = {
    all: files.length,
    flagged: files.filter((file) => flagsByFile.has(file.name)).length,
    unviewed: files.filter((file) => !isViewed(file.name)).length,
    threads: files.filter((file) => threadFiles.has(file.name)).length,
    tests: countIn('tests'),
    dependencies: countIn('dependencies'),
    generated: countIn('generated'),
    binaries: countIn('binaries')
  };
  // Flagged files come first, then the rest in the order of the patch.
  const listFiles = files
    .filter((file) => !hidden.has(file.name) && inFilter(file.name))
    .sort((a, b) =>
      flaggedFirst ? Number(flagsByFile.has(b.name)) - Number(flagsByFile.has(a.name)) : 0
    );
  const autoHidden = files.filter(
    (file) => behaviorOf(file.name) === 'hide' && !hidden.has(file.name)
  ).length;
  const { keys: shortcutKeys, label: shortcutLabel } = useShortcuts();
  const reviewLines = listFiles.reduce((sum, file) => {
    const stats = fileStats(file);
    return sum + stats.added + stats.removed;
  }, 0);
  const [ignoreSpace, setIgnoreSpace] = useSetting('ignoreWhitespace');
  const [viewedOnScroll] = useSetting('markViewedOnScroll');
  const shownPatch = useMemo(() => {
    if (patch === undefined) return patch;
    const filtered =
      hidden.size === 0 &&
      filter === 'all' &&
      autoHidden === 0 &&
      query.trim() === '' &&
      !statFilters
        ? patch
        : filterPatch(patch, (path) => !hidden.has(path) && inFilter(path));
    return ignoreSpace ? ignoreWhitespaceChanges(filtered) : filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patch, hidden, filter, query, flagsByFile, categories, ignoreSpace, statFilters, statView]);

  return {
    mrKey,
    isViewed,
    markViewed,
    toggleViewed,
    viewedCount,
    categories,
    collapseLong,
    openSince,
    behaviorOf,
    flagsByFile,
    totals,
    hiddenAll,
    setHiddenAll,
    hidden,
    toggleHidden,
    filter,
    setFilter,
    query,
    setQuery,
    counts,
    listFiles,
    autoHidden,
    shortcutKeys,
    shortcutLabel,
    reviewLines,
    ignoreSpace,
    setIgnoreSpace,
    viewedOnScroll,
    shownPatch
  };
}

export type ChangesFilesState = ReturnType<typeof useChangesFiles>;
