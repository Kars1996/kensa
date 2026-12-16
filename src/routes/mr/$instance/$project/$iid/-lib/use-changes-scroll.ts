import { useEffect, useRef } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import { fileAnchor } from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { hostOf } from '@/lib/hosts';

import { GROUP } from './group';
import type { ChangesFilesState } from './use-changes-files';
import type { ChangesPatchState } from './use-changes-patch';

export function useChangesScroll({
  instanceId,
  instances,
  whole,
  setFileComposing,
  isViewed,
  markViewed,
  toggleViewed,
  listFiles,
  shortcutKeys,
  ignoreSpace,
  setIgnoreSpace,
  viewedOnScroll
}: {
  instanceId: number;
  instances: ChangesPatchState['instances'];
  whole: ChangesPatchState['whole'];
  setFileComposing: ChangesPatchState['setFileComposing'];
  isViewed: ChangesFilesState['isViewed'];
  markViewed: ChangesFilesState['markViewed'];
  toggleViewed: ChangesFilesState['toggleViewed'];
  listFiles: ChangesFilesState['listFiles'];
  shortcutKeys: ChangesFilesState['shortcutKeys'];
  ignoreSpace: ChangesFilesState['ignoreSpace'];
  setIgnoreSpace: ChangesFilesState['setIgnoreSpace'];
  viewedOnScroll: ChangesFilesState['viewedOnScroll'];
}) {
  const canCommentOnFile =
    whole && hostOf(instances.find((item) => item.id === instanceId)).fileComments;
  /** Open the box for a comment on a whole file, and unfold the file when it is folded. */
  const commentOnFile = (path: string) => {
    document
      .getElementById(fileAnchor(GROUP, path))
      ?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')
      ?.click();
    setFileComposing(path);
    scrollToFile(fileAnchor(GROUP, path));
  };

  // The latest values, for the scroll handler and the key shortcuts, which are set up once.
  const live = useRef({
    listFiles,
    isViewed,
    markViewed,
    toggleViewed,
    canCommentOnFile,
    commentOnFile
  });
  useEffect(() => {
    live.current = {
      listFiles,
      isViewed,
      markViewed,
      toggleViewed,
      canCommentOnFile,
      commentOnFile
    };
  });
  /** The index of the file at the top of the diff. */
  const fileInView = () => {
    const container = document.getElementById('diff-scroll');
    if (!container) return 0;
    const top = container.getBoundingClientRect().top + 40;
    const names = live.current.listFiles;
    const index = names.findIndex((file) => {
      const element = document.getElementById(fileAnchor(GROUP, file.name));
      return element !== null && element.getBoundingClientRect().bottom > top;
    });
    return index === -1 ? 0 : index;
  };
  const step = (by: number) => {
    const names = live.current.listFiles;
    const target = names[Math.min(names.length - 1, Math.max(0, fileInView() + by))];
    if (target) scrollToFile(fileAnchor(GROUP, target.name));
  };
  useHotkeys(shortcutKeys('nextFile'), () => step(1));
  useHotkeys(shortcutKeys('prevFile'), () => step(-1));
  useHotkeys(shortcutKeys('toggleViewed'), () => {
    const file = live.current.listFiles[fileInView()];
    if (file && whole) live.current.toggleViewed(file.name);
  });
  useHotkeys(shortcutKeys('toggleWhitespace'), () => setIgnoreSpace(!ignoreSpace));
  useHotkeys(
    shortcutKeys('commentOnFile'),
    () => {
      const file = live.current.listFiles[fileInView()];
      if (file && live.current.canCommentOnFile) live.current.commentOnFile(file.name);
    },
    { preventDefault: true }
  );

  // Scrolling past a file marks it as viewed. A jump of many screens at once, such as clicking a
  // file in the list, is not reading, so it marks nothing.
  useEffect(() => {
    if (!viewedOnScroll || !whole) return;
    const container = document.getElementById('diff-scroll');
    if (!container) return;
    let last = container.scrollTop;
    let frame = 0;
    const check = () => {
      frame = 0;
      const moved = Math.abs(container.scrollTop - last);
      last = container.scrollTop;
      if (moved > container.clientHeight * 1.5) return;
      const top = container.getBoundingClientRect().top;
      const passed = live.current.listFiles
        .filter((file) => !live.current.isViewed(file.name))
        .filter((file) => {
          const element = document.getElementById(fileAnchor(GROUP, file.name));
          return element !== null && element.getBoundingClientRect().bottom < top + 4;
        })
        .map((file) => file.name);
      if (passed.length > 0) live.current.markViewed(passed);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [viewedOnScroll, whole]);

  return { canCommentOnFile, commentOnFile };
}

export type ChangesScrollState = ReturnType<typeof useChangesScroll>;
