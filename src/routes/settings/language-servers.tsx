import { useEffect, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { listen } from '@tauri-apps/api/event';

import { toast } from '@/components/global/toaster';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLspSettings } from '@/hooks/use-lsp';
import { useSetting } from '@/hooks/use-setting';
import type { CustomServer, LspServerInfo } from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

import { LSP_COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/language-servers')({
  component: LanguageServersPage
});

const copy = LSP_COPY.settings;

function slug(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function ServerRow({
  server,
  onToggle
}: {
  server: LspServerInfo;
  onToggle: (on: boolean) => void;
}) {
  const settings = useLspSettings();
  const test = useMutation({
    mutationFn: () => commands.lspTest(settings, server.id),
    onSuccess: (result) => toast(result.message, { tone: result.ok ? undefined : 'error' }),
    onError: (error) => toast(describeError(error), { tone: 'error' })
  });
  const queryClient = useQueryClient();
  const [line, setLine] = useState('');
  const install = useMutation({
    mutationFn: () => commands.lspInstall(server.id),
    onSuccess: (result) => {
      toast(result.ok ? copy.installed_ok(server.name) : result.message, {
        tone: result.ok ? undefined : 'error'
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lspServers });
      void queryClient.invalidateQueries({ queryKey: ['lsp', 'status'] });
    },
    onError: (error) => toast(describeError(error), { tone: 'error' }),
    onSettled: () => setLine('')
  });
  useEffect(() => {
    if (!install.isPending) return;
    const stop = listen<{ serverId: string; line: string }>('lsp:install', (event) => {
      if (event.payload.serverId === server.id) setLine(event.payload.line);
    });
    return () => void stop.then((off) => off());
  }, [install.isPending, server.id]);
  const installed = server.path !== null;
  const plan = server.install;
  return (
    <SettingsRow
      title={
        <span className='flex items-center gap-2'>
          {server.name}
          <span
            className={
              installed
                ? 'rounded-md bg-positive/12 px-1.5 py-0.5 text-[11px] text-positive'
                : 'rounded-md bg-white/6 px-1.5 py-0.5 text-[11px] text-foreground-subtle'
            }
          >
            {installed ? (server.running ? copy.running : copy.installed) : copy.missing}
          </span>
        </span>
      }
      hint={
        <>
          <span className='font-mono'>{[server.command, ...server.args].join(' ')}</span>
          {' · '}
          {copy.files(server.extensions)}
          {!installed && server.builtin && (
            <span className='mt-0.5 block'>
              {install.isPending && line
                ? line
                : plan
                  ? plan.toolFound
                    ? copy.installCommand(plan.command)
                    : copy.needsTool(plan.tool, plan.toolHint)
                  : copy.byHand}
            </span>
          )}
        </>
      }
    >
      {!installed && plan && (
        <Button
          size='sm'
          disabled={!plan.toolFound || install.isPending}
          onClick={() => install.mutate()}
        >
          {install.isPending ? copy.installing : copy.install}
        </Button>
      )}
      <Button
        variant='secondary'
        size='sm'
        disabled={!installed || test.isPending}
        onClick={() => test.mutate()}
      >
        {test.isPending ? copy.testing : copy.test}
      </Button>
      <Toggle checked={server.enabled} onChange={onToggle} label={copy.toggle(server.name)} />
    </SettingsRow>
  );
}

function AddServer({
  existing,
  onAdd
}: {
  existing: string[];
  onAdd: (server: CustomServer) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [args, setArgs] = useState('');
  const [extensions, setExtensions] = useState('');
  const [language, setLanguage] = useState('');
  const [error, setError] = useState('');

  const save = () => {
    const types = extensions
      .split(/[\s,]+/)
      .map((item) => item.replace(/^\./, ''))
      .filter(Boolean);
    const id = slug(name);
    if (!id || !command.trim() || types.length === 0) {
      setError(copy.invalid);
      return;
    }
    if (existing.includes(id)) {
      setError(copy.duplicate);
      return;
    }
    onAdd({
      id,
      name: name.trim(),
      command: command.trim(),
      args: args.split(/\s+/).filter(Boolean),
      extensions: types,
      languageId: language.trim()
    });
    setOpen(false);
    setError('');
    setName('');
    setCommand('');
    setArgs('');
    setExtensions('');
    setLanguage('');
  };

  if (!open) {
    return (
      <div className='px-4 py-3'>
        <Button variant='secondary' size='sm' onClick={() => setOpen(true)}>
          {copy.add}
        </Button>
      </div>
    );
  }
  const fields: Array<[string, string, (value: string) => void, string, string]> = [
    [copy.name, name, setName, copy.namePlaceholder, ''],
    [copy.command, command, setCommand, copy.commandPlaceholder, 'font-mono'],
    [copy.args, args, setArgs, copy.argsPlaceholder, 'font-mono'],
    [copy.extensions, extensions, setExtensions, copy.extensionsPlaceholder, 'font-mono'],
    [copy.language, language, setLanguage, copy.languagePlaceholder, 'font-mono']
  ];
  return (
    <div className='flex flex-col gap-3 px-4 py-3'>
      <div className='grid grid-cols-2 gap-3'>
        {fields.map(([label, value, set, placeholder, extra]) => (
          <label key={label} className='flex flex-col gap-1 text-xs text-foreground-subtle'>
            {label}
            <Input
              value={value}
              className={extra}
              placeholder={placeholder}
              onChange={(event) => set(event.target.value)}
            />
          </label>
        ))}
      </div>
      {error && <p className='text-xs text-negative'>{error}</p>}
      <div className='flex gap-2'>
        <Button size='sm' onClick={save}>
          {copy.save}
        </Button>
        <Button variant='secondary' size='sm' onClick={() => setOpen(false)}>
          {copy.cancel}
        </Button>
      </div>
    </div>
  );
}

function LanguageServersPage() {
  const [enabled, setEnabled] = useSetting('lspEnabled');
  const [disabled, setDisabled] = useSetting('lspDisabled');
  const [custom, setCustom] = useSetting('lspCustom');
  const settings = useLspSettings();
  const queryClient = useQueryClient();
  const servers = useQuery({
    queryKey: [...queryKeys.lspServers, settings],
    queryFn: () => commands.lspServers(settings, false)
  });
  const detect = useMutation({
    mutationFn: () => commands.lspServers(settings, true),
    onSuccess: (data) => {
      queryClient.setQueryData([...queryKeys.lspServers, settings], data);
      // A server found now changes what a diff can do, so ask again there too.
      void queryClient.invalidateQueries({ queryKey: ['lsp', 'status'] });
    }
  });
  const stop = useMutation({
    mutationFn: () => commands.lspStopAll(),
    onSuccess: () => {
      toast(copy.stopped);
      void queryClient.invalidateQueries({ queryKey: queryKeys.lspServers });
    }
  });
  const toggle = (id: string, on: boolean) =>
    setDisabled(on ? disabled.filter((item) => item !== id) : [...disabled, id]);
  const list = servers.data ?? [];
  const builtin = list.filter((server) => server.builtin);
  const own = list.filter((server) => !server.builtin);

  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup title={copy.featureGroup}>
        <SettingsRow
          settingId='language-servers-enabled'
          title={copy.enabled}
          hint={copy.enabledHint}
        >
          <Toggle checked={enabled} onChange={setEnabled} label={copy.enabled} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.serversGroup} description={copy.serversDescription}>
        {builtin.map((server) => (
          <ServerRow key={server.id} server={server} onToggle={(on) => toggle(server.id, on)} />
        ))}
        <div className='flex gap-2 px-4 py-3'>
          <Button
            variant='secondary'
            size='sm'
            disabled={detect.isPending}
            onClick={() => detect.mutate()}
          >
            {detect.isPending ? copy.detecting : copy.detect}
          </Button>
          <Button
            variant='secondary'
            size='sm'
            disabled={stop.isPending}
            onClick={() => stop.mutate()}
          >
            {copy.stopAll}
          </Button>
        </div>
      </SettingsGroup>
      <SettingsGroup title={copy.customGroup} description={copy.customDescription}>
        {custom.length === 0 && (
          <p className='px-4 py-3 text-xs text-foreground-subtle'>{copy.customEmpty}</p>
        )}
        {own.map((server) => (
          <div key={server.id} className='flex items-center'>
            <div className='min-w-0 flex-1'>
              <ServerRow server={server} onToggle={(on) => toggle(server.id, on)} />
            </div>
            <Button
              variant='secondary'
              size='sm'
              className='mr-4'
              onClick={() => setCustom(custom.filter((item) => item.id !== server.id))}
            >
              {copy.remove}
            </Button>
          </div>
        ))}
        <AddServer
          existing={[...builtin.map((server) => server.id), ...custom.map((item) => item.id)]}
          onAdd={(server) => setCustom([...custom, server])}
        />
      </SettingsGroup>
    </SettingsPage>
  );
}
