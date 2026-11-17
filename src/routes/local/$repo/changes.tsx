import { createFileRoute } from '@tanstack/react-router';

import { ChangesPane } from './-components/changes-pane';
import { ChangesPanel } from './-components/changes-panel';
import { RepoSplit } from './-components/repo-split';
import { FILE_SOURCES, type FileSource } from './-components/sources';

type Search = { file?: string; source?: FileSource };

export const Route = createFileRoute('/local/$repo/changes')({
  validateSearch: (search): Search => ({
    file: typeof search.file === 'string' ? search.file : undefined,
    source: FILE_SOURCES.find((source) => source === search.source)
  }),
  component: ChangesPage
});

function ChangesPage() {
  const repoId = Number(Route.useParams().repo);
  const { file, source } = Route.useSearch();
  return (
    <RepoSplit repoId={repoId} list={<ChangesPanel repoId={repoId} file={file} source={source} />}>
      <ChangesPane repoId={repoId} file={file} source={source} />
    </RepoSplit>
  );
}
