import { useEffect, useMemo, useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import { closeCreatePr } from '@/hooks/use-create-pr';
import { useSetting } from '@/hooks/use-setting';
import { useAi } from '@/lib/ai';
import { prepareDiff } from '@/lib/ai-input';
import { JsonAnswerError, parseAnswer, validateJson } from '@/lib/ai-json';
import { buildPrPrompt, PR_SYSTEM, type PrTweak } from '@/lib/ai-pr';
import { PR_DRAFT_SCHEMA, type PrDraftAnswer } from '@/lib/ai-schemas';
import type { Issue, PrContext, RequestPerson } from '@/lib/bindings.gen';
import { hashText } from '@/lib/hash';
import { HOSTS, type HostKind } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import { useIssueSearch } from '@/lib/issues-queries/detail';
import {
  closingNumbers,
  defaultReviewers,
  deriveDescription,
  deriveTitle,
  draftKey,
  isExistingRequestError,
  startTarget,
  startTemplate,
  toPrDraft,
  withClosingLine,
  workItemFromBranch
} from '@/lib/pr-create';
import { prRangeQuery, prTemplatesQuery } from '@/lib/pr-queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { AI_TOKENS, PR_COPY } from '@/constants';

const copy = PR_COPY.dialog;

const aiCopy = PR_COPY.ai;

export type FormProps = {
  repoId: number;
  ctx: PrContext;
  source: string;
  workItemId?: number;
  pushed: boolean;
  ahead: number;
};

export type AiState = { model: string; before: { title: string; description: string } | null };

export function usePrForm(props: FormProps) {
  const { repoId, ctx, source, workItemId, pushed } = props;
  const host = HOSTS[ctx.kind as HostKind];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const ai = useAi();

  const [strategy] = useSetting('prTargetStrategy');
  const [lastTargets, setLastTargets] = useSetting('prLastTarget');
  const [draftDefault] = useSetting('prDraftDefault');
  const [titleFrom] = useSetting('prTitleFrom');
  const [useTemplate] = useSetting('prUseTemplate');
  const [deleteDefault] = useSetting('prDeleteSource');
  const [squashDefault] = useSetting('prSquash');
  const [savedReviewers, setSavedReviewers] = useSetting('prDefaultReviewers');
  const [autoAssign] = useSetting('prAutoAssign');
  const [linkWork] = useSetting('prLinkWorkItems');
  const [openIn] = useSetting('prOpenIn');
  const [autoDescription] = useSetting('prAutoDescription');
  const [aiStyle] = useSetting('prAiStyle');
  const [aiLanguage] = useSetting('prAiLanguage');
  const [aiTestPlan] = useSetting('prAiTestPlan');
  const [aiNoFiles] = useSetting('prAiNoFileList');

  const lastKey = `${ctx.instanceId}:${ctx.projectPath}`;
  const [target, setTarget] = useState(() =>
    startTarget(strategy, ctx.defaultBranch, lastTargets[lastKey], ctx.branches, source)
  );
  const range = useQuery(prRangeQuery(repoId, target, source));
  const templates = useQuery(prTemplatesQuery(repoId));

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [version, setVersion] = useState(0);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [draft, setDraft] = useState(draftDefault);
  const [reviewers, setReviewers] = useState<RequestPerson[]>(() =>
    defaultReviewers(savedReviewers, ctx.instanceId, ctx.projectPath)
  );
  const [assignee, setAssignee] = useState<RequestPerson[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [squash, setSquash] = useState(squashDefault);
  const [deleteSource, setDeleteSource] = useState(deleteDefault);
  const [workItems, setWorkItems] = useState<Issue[]>([]);
  const [existing, setExisting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aiState, setAiState] = useState<AiState | null>(null);
  const [writing, setWriting] = useState(false);

  // What the user typed or chose is never replaced by what Kensa fills in.
  const touched = useRef({ title: false, description: false, assignee: false });
  const programmatic = useRef('');
  const filled = useRef(false);
  const autoRan = useRef(false);

  // The issues the closing line of the description names, which the pills edit.
  const closes = closingNumbers(description);
  const commitsOldestFirst = useMemo(
    () => [...(range.data?.commits ?? [])].reverse(),
    [range.data]
  );

  // The work item a branch such as feat/1242-rate-limit names. Azure DevOps only.
  const branchItem = host.create.workItems
    ? (workItemId ?? (linkWork ? workItemFromBranch(source) : null))
    : null;
  const found = useIssueSearch(ctx.instanceId, String(branchItem ?? ''), branchItem !== null);
  const linkedFromBranch = useRef(false);
  useEffect(() => {
    if (found.exact && !linkedFromBranch.current) {
      linkedFromBranch.current = true;
      setWorkItems((items) =>
        items.some((item) => item.id === found.exact?.id) ? items : [...items, found.exact as Issue]
      );
    }
  }, [found.exact]);

  const setText = (text: string) => {
    programmatic.current = text;
    setDescription(text);
    setVersion((value) => value + 1);
  };

  // Fill the title and the description once the commits and templates are known.
  useEffect(() => {
    if (filled.current || !range.isSuccess || !templates.isSuccess) return;
    if (branchItem !== null && titleFrom === 'workItem' && found.pending) return;
    filled.current = true;
    if (!touched.current.title) {
      setTitle(
        deriveTitle({
          from: titleFrom,
          branch: source,
          commits: commitsOldestFirst,
          workItem: found.exact ? { key: found.exact.key, title: found.exact.title } : null
        })
      );
    }
    if (!touched.current.description) {
      const chosen = useTemplate ? startTemplate(templates.data) : null;
      setTemplateName(chosen?.name ?? null);
      setText(chosen ? chosen.body : deriveDescription(commitsOldestFirst));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.isSuccess, templates.isSuccess, found.pending]);

  // Assign the user when they asked for it. GitLab needs the id, which the member search gives.
  useEffect(() => {
    if (!autoAssign || !host.create.assignee) return;
    void commands
      .searchRequestPeople(ctx.instanceId, ctx.projectPath, ctx.me)
      .then((people) => {
        const me = people.find((person) => person.username.toLowerCase() === ctx.me.toLowerCase());
        if (me && !touched.current.assignee) setAssignee([me]);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const template = templates.data?.find((item) => item.name === templateName) ?? null;

  // The model's draft. It fills the fields, which stay editable, and nothing is sent.
  const writeWithAi = async (tweak: PrTweak = null, fresh = false) => {
    const data = range.data;
    if (!data || data.commits.length === 0) {
      setNotice(aiCopy.noChanges);
      return;
    }
    const diff = prepareDiff(queryClient, data.patch);
    if (diff.tooBig) {
      setNotice(diff.tooBig);
      return;
    }
    const key = draftKey({
      headSha: data.commits[0].sha,
      template: template ? hashText(template.body) : '',
      style: aiStyle,
      language: aiLanguage,
      testPlan: aiTestPlan,
      noFileList: aiNoFiles,
      tweak: `${tweak ?? ''}${workItems.map((item) => item.id).join(',')}`
    });
    if (fresh) ai.forget(key);
    setNotice(null);
    setWriting(true);
    try {
      const saved = tweak ? null : ai.cached(key);
      const old = saved ? parseAnswer(saved) : null;
      let answer =
        old && validateJson(old, PR_DRAFT_SCHEMA).length === 0 ? (old as PrDraftAnswer) : null;
      if (!answer) {
        answer = await ai.completeJson<PrDraftAnswer>({
          name: 'pr_draft',
          schema: PR_DRAFT_SCHEMA,
          maxTokens: AI_TOKENS.prDescription,
          system: PR_SYSTEM,
          prompt: buildPrPrompt({
            branch: source,
            target,
            commits: commitsOldestFirst,
            diff,
            template: template?.body ?? null,
            workItems: workItems.map((item) => ({ key: item.key, title: item.title })),
            style: aiStyle,
            language: aiLanguage,
            testPlan: aiTestPlan,
            noFileList: aiNoFiles,
            tweak,
            current: tweak ? { title, description } : null
          })
        });
        if (!tweak) ai.remember(key, JSON.stringify(answer));
      }
      const parsed = toPrDraft(answer);
      setAiState((previous) => ({
        model: ai.model,
        before: previous?.before ?? { title, description }
      }));
      setTitle(parsed.title);
      touched.current.title = true;
      setText(closes.length > 0 ? withClosingLine(parsed.description, closes) : parsed.description);
      touched.current.description = true;
    } catch (error) {
      setNotice(
        error instanceof JsonAnswerError
          ? aiCopy.unreadable
          : `${aiCopy.failed}: ${describeError(error)}`
      );
    } finally {
      setWriting(false);
    }
  };

  const canAi = ai.on('prDescription');
  useEffect(() => {
    if (!autoDescription || !canAi || autoRan.current || !filled.current) return;
    if (touched.current.title && touched.current.description) return;
    if (!range.data || range.data.commits.length === 0) return;
    // A tick later, so the draft starts after the fields were filled.
    const timer = setTimeout(() => {
      if (autoRan.current) return;
      autoRan.current = true;
      void writeWithAi();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.data, templates.isSuccess, found.pending, canAi]);

  const chooseTemplate = (name: string | null) => {
    const next = templates.data?.find((item) => item.name === name) ?? null;
    const empty = description.trim() === '';
    if (empty || description === template?.body) {
      setText(next?.body ?? '');
    } else if (next) {
      setText(`${description.replace(/\s+$/, '')}\n\n${next.body}`);
    }
    touched.current.description = !(empty || description === template?.body);
    setTemplateName(name);
  };

  const changeCloses = (numbers: number[]) => {
    setText(withClosingLine(description, numbers));
    // The line is the user's choice, so a later template or draft keeps it.
    touched.current.description = true;
  };

  const sameBranch = source === target;
  const missingBranch = source === '';
  const blocked = !pushed || sameBranch || missingBranch;
  const [uploading, setUploading] = useState(0);
  const ready = title.trim() !== '' && !blocked && uploading === 0;

  const create = useMutation({
    mutationFn: () =>
      commands.createMergeRequest(ctx.instanceId, ctx.projectPath, {
        sourceBranch: source,
        targetBranch: target,
        title: title.trim(),
        description,
        draft,
        reviewers: reviewers.map((person) => person.id),
        assignee: assignee[0]?.id ?? null,
        labels,
        squash,
        deleteSourceBranch: deleteSource,
        workItemIds: workItems.map((item) => item.id)
      }),
    onSuccess: async (created) => {
      setLastTargets({ ...lastTargets, [lastKey]: target });
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
      closeCreatePr();
      if (created.warnings.length > 0) {
        showError(`${copy.createdWithProblems}…`, created.warnings.join('\n'));
      }
      if (openIn === 'browser') {
        void openUrl(created.row.webUrl);
        return;
      }
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(created.row.instanceId),
          project: String(created.row.projectId),
          iid: String(created.row.iid)
        }
      });
    },
    onError: (error) => {
      const message = describeError(error);
      if (isExistingRequestError(message)) {
        setExisting(message);
        return;
      }
      setNotice(`${copy.failed}: ${message}`);
    }
  });

  const openExisting = useMutation({
    mutationFn: () => commands.findExistingRequest(ctx.instanceId, ctx.projectPath, source),
    onSuccess: async (row) => {
      if (!row) {
        setNotice(copy.existingFailed);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
      closeCreatePr();
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(row.instanceId),
          project: String(row.projectId),
          iid: String(row.iid)
        }
      });
    },
    onError: (error) => setNotice(describeError(error))
  });

  // Ctrl+Enter in the editor reaches both the editor and the form before React renders again. A ref
  // stops the second call.
  const sending = useRef(false);
  const submit = () => {
    if (!ready || sending.current) return;
    sending.current = true;
    create.mutate(undefined, {
      onSettled: () => {
        sending.current = false;
      }
    });
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  // The fields the user edits by hand are theirs, so a later draft or template leaves them alone.
  const editTitle = (value: string) => {
    touched.current.title = true;
    setTitle(value);
  };
  const editDescription = (markdown: string) => {
    if (markdown !== programmatic.current) touched.current.description = true;
    setDescription(markdown);
  };
  const editAssignee = (people: RequestPerson[]) => {
    touched.current.assignee = true;
    setAssignee(people);
  };

  return {
    host,
    savedReviewers,
    setSavedReviewers,
    target,
    setTarget,
    range,
    templates,
    title,
    setTitle,
    description,
    setDescription,
    version,
    templateName,
    draft,
    setDraft,
    reviewers,
    setReviewers,
    assignee,
    setAssignee,
    labels,
    setLabels,
    squash,
    setSquash,
    deleteSource,
    setDeleteSource,
    workItems,
    setWorkItems,
    existing,
    notice,
    aiState,
    setAiState,
    writing,
    editTitle,
    editDescription,
    editAssignee,
    closes,
    setText,
    writeWithAi,
    canAi,
    chooseTemplate,
    changeCloses,
    sameBranch,
    missingBranch,
    ready,
    create,
    openExisting,
    submit,
    setUploading,
    onKey
  };
}
