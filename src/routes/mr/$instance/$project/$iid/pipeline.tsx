import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import { RowMenu } from '@/components/global/row-menu';
import { mergeRequestPipelineQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const Route = createFileRoute('/mr/$instance/$project/$iid/pipeline')({
  component: PipelinePage
});

const copy = COPY.mr.pipelinePage;

const TONE: Record<string, string> = {
  success: 'bg-positive',
  failed: 'bg-negative',
  running: 'bg-info',
  pending: 'bg-warning',
  created: 'bg-foreground-subtle',
  canceled: 'bg-foreground-subtle',
  skipped: 'bg-foreground-subtle',
  manual: 'bg-warning'
};

const dot = (status: string) => TONE[status] ?? 'bg-foreground-subtle';

function seconds(value: number | null) {
  if (value === null) return '';
  return value >= 60
    ? `${Math.floor(value / 60)} m ${Math.round(value % 60)} s`
    : `${Math.round(value)} s`;
}

/** The latest pipeline: its status, then the jobs grouped by stage. */
function PipelinePage() {
  const params = Route.useParams();
  const { data: pipeline, isPending } = useQuery(
    mergeRequestPipelineQuery(Number(params.instance), Number(params.project), Number(params.iid))
  );
  if (isPending) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;
  if (!pipeline) return <p className='p-6 text-[13px] text-foreground-subtle'>{copy.none}</p>;

  // Stages keep the order GitLab gives the jobs in.
  const stages: Array<{ name: string; jobs: typeof pipeline.jobs }> = [];
  for (const job of pipeline.jobs) {
    const stage = stages.find((item) => item.name === job.stage);
    if (stage) stage.jobs.push(job);
    else stages.push({ name: job.stage, jobs: [job] });
  }
  return (
    <div className='min-h-0 flex-1 overflow-y-auto px-6 py-4'>
      <div className='mx-auto flex max-w-[860px] flex-col gap-5'>
        <div className='flex items-center gap-3'>
          <span className={cn('size-2.5 rounded-full', dot(pipeline.status))} />
          <h2 className='text-base font-semibold'>
            {copy.title} #{pipeline.id}
          </h2>
          <span className='text-sm text-foreground-muted'>{pipeline.status}</span>
          <span className='flex-1' />
          <button
            type='button'
            onClick={() => void openUrl(pipeline.webUrl)}
            className='h-7 rounded-md px-2.5 text-xs text-foreground-muted transition-colors hover:bg-white/6 hover:text-foreground'
          >
            {copy.open}
          </button>
        </div>
        {stages.map((stage) => (
          <section key={stage.name}>
            <h3 className='mb-1.5 text-xs font-medium text-foreground-subtle'>{stage.name}</h3>
            <ul className='overflow-hidden rounded-xl bg-well ring-1 ring-white/7'>
              {stage.jobs.map((job) => (
                <RowMenu
                  key={job.id}
                  items={() => [
                    { label: COPY.menus.openJob, onSelect: () => void openUrl(job.webUrl) },
                    {
                      label: COPY.menus.copyLink,
                      onSelect: () => void navigator.clipboard.writeText(job.webUrl)
                    },
                    {
                      label: COPY.menus.copyName,
                      onSelect: () => void navigator.clipboard.writeText(job.name)
                    }
                  ]}
                >
                  <li className='border-b border-white/6 last:border-b-0'>
                    <button
                      type='button'
                      onClick={() => void openUrl(job.webUrl)}
                      className='flex h-9 w-full items-center gap-3 px-3 text-left transition-colors hover:bg-white/3'
                    >
                      <span className={cn('size-2 rounded-full', dot(job.status))} />
                      <span className='min-w-0 flex-1 truncate text-[13px]'>{job.name}</span>
                      <span className='text-xs text-foreground-subtle'>{job.status}</span>
                      <span className='w-16 text-right text-xs text-foreground-subtle tabular-nums'>
                        {seconds(job.durationSecs)}
                      </span>
                    </button>
                  </li>
                </RowMenu>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
