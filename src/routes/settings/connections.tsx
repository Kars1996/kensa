import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { FaChevronDown } from 'react-icons/fa';

import { ProviderIcon } from '@/components/global/provider-icon';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { instancesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { AddAzureDialog } from './-components/add-azure-dialog';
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
  const [addingAzure, setAddingAzure] = useState(false);
  const { data: instances = [] } = useQuery(instancesQuery);
  return (
    <SettingsPage
      title={copy.title}
      description={copy.description}
      actions={
        <div className='flex gap-2'>
          <Button
            data-setting-id='run-setup'
            variant='ghost'
            size='sm'
            onClick={() => void navigate({ to: '/onboarding/connect' })}
          >
            {COPY.onboarding.runAgain}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button data-setting-id='add-connection' size='sm' />}>
              {copy.addConnection}
              <FaChevronDown size={9} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-52'>
              <DropdownMenuItem onClick={() => setAdding(true)}>
                <ProviderIcon kind='gitlab' size={14} />
                {copy.addGitlab}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setAddingGithub(true)}>
                <ProviderIcon kind='github' size={14} />
                {copy.addGithub}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setAddingAzure(true)}>
                <ProviderIcon kind='azure' size={14} />
                {copy.addAzure}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
      <AddAzureDialog open={addingAzure} onOpenChange={setAddingAzure} />
    </SettingsPage>
  );
}
