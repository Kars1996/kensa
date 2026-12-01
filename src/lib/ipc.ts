import { COPY } from '@/constants';

import type { AppError } from './bindings.gen';

export { commands } from './bindings.gen';
export type {
  AppError,
  ApprovalState,
  CommentPosition,
  Discussion,
  DraftNote,
  Note,
  NotePosition,
  UploadedFile,
  LabelInfo,
  Member,
  MergeOptions,
  MergeRequestUpdate,
  Milestone,
  Branch,
  ChangeEntry,
  ChangeStatus,
  CommitDetail,
  CommitInfo,
  Contributor,
  Graph,
  ConnectionReport,
  FoundRepo,
  GraphRow,
  HttpEntry,
  InboxRefresh,
  Instance,
  LocalRepo,
  LogEntry,
  MergeRequestDetail,
  MergeRequestRow,
  MrCommit,
  MrVersion,
  Person,
  RebaseMode,
  ReviewerVote,
  VoteKind,
  PipelineInfo,
  RangeKind,
  RefLabel,
  RemoteRepo,
  ReviewDecision,
  RepoStatus,
  Unpushed
} from './bindings.gen';

function isAppError(error: unknown): error is AppError {
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error;
}

/** Turn a rejected command into a sentence for the user. */
export function describeError(error: unknown): string {
  if (!isAppError(error)) return COPY.errors.unknown;
  if (error.code === 'notARepo') return COPY.errors.notARepo(error.message);
  return error.message;
}
