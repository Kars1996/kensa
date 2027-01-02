import type {
  CommentPosition,
  Discussion,
  DraftNote,
  MergeRequestDetail,
  NotePosition
} from '@/lib/bindings.gen';

type Placed = {
  newPath?: string;
  oldPath?: string;
  newLine?: number | null;
  oldLine?: number | null;
};

/** The file a position is on. */
function positionPath(position: Placed | null | undefined): string | null {
  return position ? position.newPath || position.oldPath || null : null;
}

/**
 * Whether a position is on a whole file. Every host writes it the same way once Rust has read it:
 * a path and no line. GitLab says `position_type: file`, GitHub `subject_type: file`, and Azure
 * DevOps a thread context with a path and no range.
 */
function isFileLevel(position: NotePosition | null | undefined): boolean {
  return (
    position != null &&
    positionPath(position) !== null &&
    position.newLine == null &&
    position.oldLine == null
  );
}

/** The threads that are on a whole file, for one file of the diff. */
export function fileThreads(discussions: Discussion[], path: string): Discussion[] {
  return discussions.filter((discussion) => {
    const position = discussion.notes[0]?.position;
    return isFileLevel(position) && positionPath(position) === path;
  });
}

/** The pending comments that are on a whole file, for one file of the diff. */
export function fileDrafts(drafts: DraftNote[], path: string): DraftNote[] {
  return drafts.filter(
    (draft) =>
      !draft.replyTo && isFileLevel(draft.position) && positionPath(draft.position) === path
  );
}

/** The position to send for a comment on a whole file. */
export function filePosition(
  file: { name: string; prevName?: string },
  detail: Pick<MergeRequestDetail, 'baseSha' | 'startSha' | 'headSha'>
): CommentPosition {
  return {
    kind: 'file',
    oldPath: file.prevName ?? file.name,
    newPath: file.name,
    oldLine: null,
    newLine: null,
    startLine: null,
    baseSha: detail.baseSha,
    startSha: detail.startSha,
    headSha: detail.headSha
  };
}
