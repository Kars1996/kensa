import { open } from '@tauri-apps/plugin-dialog';

import type { UploadedFile } from '@/lib/bindings.gen';
import type { HostInfo } from '@/lib/hosts';
import { commands } from '@/lib/ipc';
import { uploadName, type UploadNaming } from '@/lib/upload-names';

import { COPY } from '@/constants';

/** Where an upload belongs: a request (merge or pull request) or an issue. */
export type UploadTarget =
  | { kind: 'request'; host: HostInfo; instanceId: number; projectId: number; iid: number }
  | { kind: 'issue'; host: HostInfo; instanceId: number; issueId: number | null };

/**
 * What to upload. A `File` comes from a paste or a browser file field, so its bytes pass through
 * the page as base64. A `path` is a file on disk, from the file dialog or a drop, and Rust reads
 * it in chunks, so a big file never passes through the page.
 */
export type UploadSource = File | { path: string; name: string };

const MB = 1024 * 1024;

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}

/**
 * The source under its upload name. A `File` is copied with the new name, a path keeps its path and
 * gets the name Rust uploads it under. Every editor calls this, so one setting covers them all.
 */
export function nameSource(source: UploadSource, mode: UploadNaming): UploadSource {
  const name = uploadName(source.name || 'file', mode);
  if (name === source.name) return source;
  return source instanceof File
    ? new File([source], name, { type: source.type, lastModified: source.lastModified })
    : { path: source.path, name };
}

/** The name shown for a source. */
export function sourceName(source: UploadSource): string {
  return source.name || 'file';
}

/**
 * Upload one file to the host of the target and return the markdown that shows it. This is the one
 * upload path of every editor. The command depends on the host and on the context: GitLab keeps the
 * file in the project, Azure DevOps attaches it to the pull request or the work item, and GitHub
 * commits it to the repository when the user allowed that in settings.
 */
export async function uploadAttachment(
  target: UploadTarget,
  source: UploadSource
): Promise<UploadedFile> {
  const { host } = target;
  if (host.uploads === 'none') throw new Error(COPY.uploads.unsupported(host.label));
  const size = source instanceof File ? source.size : null;
  if (size !== null && host.uploadLimitMb !== null && size > host.uploadLimitMb * MB) {
    throw new Error(COPY.uploads.tooBig(host.uploadLimitMb));
  }
  if (source instanceof File) {
    const data = await toBase64(source);
    const name = source.name || 'file';
    return target.kind === 'request'
      ? commands.uploadFile(target.instanceId, target.projectId, target.iid, name, data)
      : commands.uploadIssueAttachment(target.instanceId, name, data, target.issueId);
  }
  // Rust reads the name from the path. It only gets a name when the name changed.
  const renamed = source.name !== fileNameOf(source.path) ? source.name : null;
  return target.kind === 'request'
    ? commands.uploadFilePath(target.instanceId, target.projectId, target.iid, source.path, renamed)
    : commands.uploadIssueFilePath(target.instanceId, source.path, target.issueId, renamed);
}

/** The last part of a file path, for either kind of separator. */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() || 'file';
}

/** Ask for files with the system dialog. The answer is paths, which Rust reads from disk. */
export async function pickFiles(): Promise<UploadSource[]> {
  const picked = await open({ multiple: true, directory: false });
  if (!picked) return [];
  const paths = Array.isArray(picked) ? picked : [picked];
  return paths.map((path) => ({ path, name: fileNameOf(path) }));
}

/** Whether the page runs inside the Tauri shell, where the file dialog and file drops give paths. */
export function hasShell(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
