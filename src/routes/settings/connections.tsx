import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { instancesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { AddGithubDialog } from './-components/add-github-dialog';
import { AddGitlabDialog } from './-components/add-gitlab-dialog';
import { ConnectionCard } from './-components/connection-card';
import { SettingsPage } from './-components/settings-page';

export const Route = createFileRoute('/settings/connections')({ component: ConnectionsPage });

function ConnectionsPage() {
  const copy = COPY.settings.connections;
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [addingGithub, setAddingGithub] = useState(false);
  const { data: instances = [] } = useQuery(instancesQuery);
  return (
    <SettingsPage
      title={copy.title}
      description={copy.description}
      actions={
        <div className='flex gap-2'>
          <Button
            variant='ghost'
            size='sm'
            onClick={() => void navigate({ to: '/onboarding/connect' })}
          >
            {COPY.onboarding.runAgain}
          </Button>
          <Button variant='secondary' size='sm' onClick={() => setAddingGithub(true)}>
            {copy.addGithub}
          </Button>
          <Button size='sm' onClick={() => setAdding(true)}>
            {copy.addGitlab}
          </Button>
        </div>
      }
    >
      {instances.length === 0 ? (
        <p className='text-[13px] text-foreground-subtle'>{copy.empty}</p>
      ) : (
        <div className='flex flex-col gap-3'>
          {instances.map((instance) => (
            <ConnectionCard key={instance.id} instance={instance} />
          ))}
        </div>
      )}
      <AddGitlabDialog open={adding} onOpenChange={setAdding} />
      <AddGithubDialog open={addingGithub} onOpenChange={setAddingGithub} />
    </SettingsPage>
  );
}
