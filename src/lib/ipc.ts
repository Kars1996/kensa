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
  MergeOptions,
  MergeRequestUpdate,
  Milestone,
  Branch,
  BranchDeleteResult,
  BranchStat,
  BranchStats,
  RemoteDeletePlan,
  ChangeEntry,
  ChangeStatus,
  CommitDetail,
  CommitInfo,
  Contributor,
  LogCommit,
  LogPage,
  ConnectionReport,
  FoundRepo,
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
  PipelineJob,
  RangeKind,
  RefLabel,
  RemoteRepo,
  ReviewDecision,
  RepoStatus,
  ThreadStatus,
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
