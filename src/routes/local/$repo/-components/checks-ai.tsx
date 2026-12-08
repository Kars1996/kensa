import { useState, type ReactNode } from 'react';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { MarkdownTable, MarkdownTd, MarkdownTh } from '@/components/global/markdown-table';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useAi } from '@/lib/ai';
import { buildChecksPrompt, CHECKS_SYSTEM, checksKey } from '@/lib/ai-checks';
import type { GitRun, ParsedChecks } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';

import { AI_TOKENS, COPY } from '@/constants';

const copy = COPY.gitChecks;

function CodeBlock({ children }: { children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const text = typeof children === 'string' ? children : '';
  return (
    <div className='group/code relative my-2'>
      <pre className='overflow-x-auto rounded-[10px] bg-well px-3 py-2 pr-16 font-mono text-[12px] leading-5 ring-1 ring-line-subtle'>
        {children}
      </pre>
      <button
        type='button'
        onClick={() => {
          void navigator.clipboard.writeText(text.replace(/\n$/, '')).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className='absolute top-1.5 right-1.5 rounded-md bg-surface-3 px-2 py-0.5 text-[11px] text-foreground-muted transition-colors hover:bg-surface-3 hover:text-foreground'
      >
        {copied ? copy.ai.copied : copy.ai.copy}
      </button>
    </div>
  );
}

/** The model's answer. Commands come as blocks with a copy button, and nothing in it runs by itself. */
export function AiAnswer({ source }: { source: string }) {
  return (
    <div className='text-[13.5px] leading-6 text-foreground [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-[13px] [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc'>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <>{children}</>,
          table: MarkdownTable,
          th: MarkdownTh,
          td: MarkdownTd,
          code: ({ className, children }) => {
            const text = String(children);
            const block = (className ?? '').startsWith('language-') || text.includes('\n');
            return block ? (
              <CodeBlock>{text}</CodeBlock>
            ) : (
              <code className='rounded bg-surface-3 px-1 py-px font-mono text-[12px]'>
                {children}
              </code>
            );
          }
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

/**
 * "Explain and suggest a fix" for a failed commit, push or hook. The answer is kept in the AI cache,
 * labelled with the model, can be dismissed, and is never applied by itself.
 */
export function ChecksAi({
  repoId,
  run,
  parsed,
  staged,
  hooks
}: {
  repoId: number;
  run: GitRun;
  parsed: ParsedChecks | null;
  staged: string[];
  hooks: Array<{ name: string; commands: string[] }>;
}) {
  const ai = useAi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!ai.on('checks')) return null;
  const key = checksKey(run);
  const text = ai.cached(key);

  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const prompt = await buildChecksPrompt({ repoId, run, parsed, staged, hooks });
      ai.remember(key, await ai.complete(CHECKS_SYSTEM, prompt, AI_TOKENS.checks));
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='flex flex-col gap-2 rounded-[14px] bg-surface-1 p-3.5 ring-1 ring-line'>
      <div className='flex items-center gap-2'>
        {text ? (
          <SparkLabel onDismiss={() => ai.forget(key)}>{copy.ai.written(ai.model)}</SparkLabel>
        ) : (
          <Button variant='secondary' size='sm' disabled={busy} onClick={() => void ask()}>
            {busy ? copy.actions.explaining : copy.actions.explain}
          </Button>
        )}
        {text && (
          <Button variant='ghost' size='sm' disabled={busy} onClick={() => void ask()}>
            {busy ? copy.actions.explaining : copy.actions.explainAgain}
          </Button>
        )}
        {error && <span className='text-xs text-negative'>{`${copy.ai.failed}: ${error}`}</span>}
      </div>
      {text && <AiAnswer source={text} />}
    </div>
  );
}
