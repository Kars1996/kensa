/** Words for language servers: hover and go to definition in a diff. */
export const LSP_COPY = {
  chip: {
    ready: 'Code intelligence',
    approximate: 'Approximate',
    off: 'Code intelligence off',
    unavailable: 'Code intelligence unavailable'
  },
  /** The sentence behind the chip, by state. `{server}` is the name of the server. */
  status: {
    ready: (server: string) => `${server} answers hover and go to definition.`,
    approximate: (server: string) =>
      `${server} reads your clone, which is not at this request's latest commit. Results can be off. Check out the request branch for exact answers.`,
    disabled: 'Code intelligence is turned off in Settings, Language servers.',
    noLanguage: 'No language server handles this kind of file.',
    notInstalled: (server: string, command: string) =>
      `${server} needs ${command} on your PATH. Install it and Kensa finds it by itself.`,
    noClone:
      'Hover and go to definition need a local clone of this project. Add one in Settings, Editor and local repos.',
    failed: (server: string) => `${server} stopped or would not start.`
  },
  hint: 'Hover a name to see what it is. Hold Ctrl or Cmd and click to go to its definition.',
  card: {
    label: 'Symbol details',
    loading: 'Asking the language server',
    more: (count: number) => `and ${count} more`,
    inCall: 'In this call',
    definition: 'Go to definition',
    references: 'Find references',
    referencesTitle: (count: number) => `${count} ${count === 1 ? 'place' : 'places'}`,
    noReferences: 'No other places found.',
    hold: 'Ctrl/⌘ + click',
    approximate: 'Approximate',
    approximateHint: 'Your clone is not at this commit, so this can be off.'
  },
  jump: {
    none: 'No definition found.',
    outside: (path: string) => `Opened ${path} in your editor.`,
    failed: 'The language server could not answer.'
  },
  settings: {
    nav: 'Language servers',
    summaryOn: 'Hover and definitions on',
    summaryOff: 'Hover and definitions off',
    title: 'Language servers',
    description:
      'Hover a name in a diff to see its type, and click it with Ctrl or Cmd to go to its definition. Kensa looks for language servers on your PATH, in the usual tool folders and in VS Code, and works in your local clone.',
    featureGroup: 'Code intelligence',
    enabled: 'Hover and go to definition',
    enabledHint:
      'Needs a local clone of the project and a language server. Kensa finds the ones already on this computer, and can install the common ones for you.',
    serversGroup: 'Servers',
    serversDescription:
      'The first installed server for a kind of file answers. Servers you add come first.',
    detect: 'Detect again',
    detecting: 'Looking',
    stopAll: 'Stop running servers',
    stopped: 'Servers stopped.',
    installed: 'Installed',
    missing: 'Not installed',
    install: 'Install',
    installing: 'Installing',
    installed_ok: (name: string) => `${name} installed.`,
    needsTool: (tool: string, hint: string) => `Needs ${tool}. ${hint}`,
    installCommand: (command: string) => `Runs ${command}`,
    byHand: 'Install it yourself, then press Detect again.',
    running: 'Running',
    files: (extensions: string[]) => extensions.map((extension) => `.${extension}`).join(' '),
    test: 'Test',
    testing: 'Testing',
    toggle: (name: string) => `Use ${name}`,
    remove: 'Remove',
    customGroup: 'Your own servers',
    customDescription:
      'Any server that speaks the Language Server Protocol over standard input and output.',
    customEmpty: 'None yet.',
    add: 'Add server',
    name: 'Name',
    namePlaceholder: 'Zig',
    command: 'Command',
    commandPlaceholder: 'zls',
    args: 'Arguments',
    argsPlaceholder: '--stdio',
    extensions: 'File types',
    extensionsPlaceholder: 'zig, zon',
    language: 'Language id',
    languagePlaceholder: 'zig',
    save: 'Add',
    cancel: 'Cancel',
    invalid: 'A name, a command and at least one file type are needed.',
    duplicate: 'A server with that name is already added.'
  }
} as const;
