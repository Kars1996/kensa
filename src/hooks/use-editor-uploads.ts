import { useCallback, useEffect, useRef, useState } from 'react';

import { getCurrentWebview } from '@tauri-apps/api/webview';

import { useSetting } from '@/hooks/use-setting';
import { fileNameOf } from '@/lib/paths';
import { useHost } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { useShellActions } from '@/lib/shell-context';
import {
  hasShell,
  nameSource,
  pickFiles,
  sourceName,
  uploadAttachment,
  type UploadSource
} from '@/lib/uploads';

import { COPY } from '@/constants';

/** The upload a legacy editor passes: a name and the bytes as base64. Issue editors use it. */
export type CustomUpload = (fileName: string, dataBase64: string) => Promise<{ markdown: string }>;

type Options = {
  instanceId: number;
  projectId: number;
  /** The request the text belongs to. Azure DevOps attaches the file to it. */
  iid?: number;
  custom?: CustomUpload;
  /** Gets the markdown of every file that went up, in the order they were chosen. */
  onUploaded: (markdown: string[]) => void;
};

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}

/**
 * Everything an editor needs to take files: the upload itself, the names still going up, the file
 * dialog, a native drop on the element in `rootRef`, and the GitHub opt-in. Host rules come from
 * `HOSTS[kind].uploads`.
 */
export function useEditorUploads({ instanceId, projectId, iid, custom, onUploaded }: Options) {
  const host = useHost(instanceId);
  const { showError } = useShellActions();
  const [repoOn, setRepoOn] = useSetting('uploadsGithubRepo');
  const [branch] = useSetting('uploadsGithubBranch');
  const [naming] = useSetting('uploadNames');
  const [ownBucket] = useSetting('uploadsS3');
  const [pending, setPending] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const uploadedRef = useRef(onUploaded);
  useEffect(() => {
    uploadedRef.current = onUploaded;
  });

  // An editor with its own upload (issues) already knows where files go. So does a bucket of the
  // user's own, which takes files for every host and has no host limit.
  const support = custom || ownBucket ? 'native' : host.uploads;
  const blocked = support === 'repo' && !repoOn;
  const disabled = support === 'none';

  const upload = useCallback(
    async (chosen: UploadSource[]) => {
      if (chosen.length === 0) return;
      if (blocked) {
        setAsking(true);
        return;
      }
      // One place names every file, so comments, descriptions, file comments and issues agree.
      const sources = chosen.map((source) => nameSource(source, naming));
      const names = sources.map(sourceName);
      setPending((list) => [...list, ...names]);
      // Send them all at once, then add them in the order they were chosen.
      const results = await Promise.all(
        sources.map(async (source) => {
          try {
            if (custom) {
              if (!(source instanceof File)) throw new Error(COPY.uploads.shellOnly);
              return await custom(source.name || 'file', await toBase64(source));
            }
            const uploadHost = ownBucket
              ? { ...host, uploads: 'native' as const, uploadLimitMb: null }
              : host;
            return await uploadAttachment(
              { kind: 'request', host: uploadHost, instanceId, projectId, iid: iid ?? 0 },
              source
            );
          } catch (error) {
            showError(COPY.editor.uploadFailed, describeError(error));
            return null;
          } finally {
            setPending((list) => {
              const next = [...list];
              const at = next.indexOf(sourceName(source));
              if (at !== -1) next.splice(at, 1);
              return next;
            });
          }
        })
      );
      const done = results.flatMap((item) => (item ? [item.markdown] : []));
      if (done.length > 0) uploadedRef.current(done);
    },
    [blocked, custom, host, ownBucket, instanceId, projectId, iid, naming, showError]
  );

  /** The clip button: the system dialog in the app, a file field in a plain browser. */
  const attach = useCallback(
    async (fallback: () => void) => {
      if (disabled) return;
      if (blocked) {
        setAsking(true);
        return;
      }
      if (custom || !hasShell()) {
        fallback();
        return;
      }
      try {
        await upload(await pickFiles());
      } catch (error) {
        showError(COPY.editor.uploadFailed, describeError(error));
      }
    },
    [blocked, custom, disabled, showError, upload]
  );

  // A file dropped on the window reaches the page as paths. Only the editor under the pointer takes it.
  useEffect(() => {
    if (custom || !hasShell()) return;
    const inside = (position: { x: number; y: number }) => {
      const box = rootRef.current?.getBoundingClientRect();
      if (!box) return false;
      const x = position.x / window.devicePixelRatio;
      const y = position.y / window.devicePixelRatio;
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    };
    let stop: (() => void) | undefined;
    let closed = false;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === 'leave') setDragging(false);
        else if (payload.type === 'drop') {
          setDragging(false);
          if (inside(payload.position)) {
            void upload(
              payload.paths.map((path) => ({
                path,
                name: fileNameOf(path)
              }))
            );
          }
        } else setDragging(inside(payload.position));
      })
      .then((unlisten) => {
        if (closed) unlisten();
        else stop = unlisten;
      });
    return () => {
      closed = true;
      stop?.();
    };
  }, [custom, upload]);

  return {
    host,
    rootRef,
    pending,
    dragging,
    disabled,
    blocked,
    asking,
    branch,
    upload,
    attach,
    dismiss: () => setAsking(false),
    enable: () => {
      setRepoOn(true);
      setAsking(false);
    },
    /** What the clip button says when it is hovered. */
    tip: blocked ? COPY.uploads.githubOff : COPY.editor.attach
  };
}
