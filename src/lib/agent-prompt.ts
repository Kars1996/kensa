import type { QueryClient } from '@tanstack/react-query';

import {
  buildAgentPrompt,
  promptParts,
  type PromptFacts,
  type PromptOptions,
  type PromptWords
} from '@/lib/agent-prompt-model';
import {
  discussionsQuery,
  draftsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery
} from '@/lib/queries';

import { WORK_COPY } from '@/constants';

export const AGENT_WORDS: PromptWords = WORK_COPY.agentPrompt.words;

export type AgentPromptSubject = { instanceId: number; projectId: number; iid: number };

/** Gather the request, its threads, its drafts and its patch from what Kensa has. */
export async function collectPromptFacts(
  queryClient: QueryClient,
  subject: AgentPromptSubject,
  mark: string
): Promise<PromptFacts> {
  const { instanceId, projectId, iid } = subject;
  const detail = await queryClient.ensureQueryData(mergeRequestQuery(instanceId, projectId, iid));
  const [discussions, drafts, patch] = await Promise.all([
    queryClient.fetchQuery(discussionsQuery(instanceId, projectId, iid)),
    queryClient.fetchQuery(draftsQuery(instanceId, projectId, iid)).catch(() => []),
    queryClient
      .ensureQueryData(mergeRequestPatchQuery(instanceId, projectId, iid, detail.headSha))
      .catch(() => null)
  ]);
  return {
    title: detail.row.title,
    mark,
    source: detail.row.sourceBranch,
    target: detail.row.targetBranch,
    url: detail.row.webUrl,
    ...promptParts(discussions, drafts, patch)
  };
}

export const agentPromptText = (facts: PromptFacts, options: PromptOptions) =>
  buildAgentPrompt(facts, options, AGENT_WORDS);
