export const ONBOARDING_COPY = {
  onboarding: {
    dry: 'Preview: nothing is saved',
    cannotMaximise: 'The window stays this size during setup',
    back: 'Back',
    continue: 'Continue',
    working: 'Working…',
    welcome: {
      title: 'Review code, not notifications.',
      body: 'Every review request from GitLab and GitHub in one list. Risky files come first, so your time goes where a bug would hurt.',
      start: 'Get started'
    },
    connect: {
      eyebrow: '1 of 5 · Connect',
      title: 'Connect a host',
      subtitle:
        'Kensa talks to your host directly from this computer. There is no Kensa server in between. Connect one now and add more later.',
      providers: { gitlab: 'GitLab', github: 'GitHub', azure: 'Azure DevOps' },
      addAnother: 'Connect another host',
      githubHint: 'Needs read access to pull requests and repository contents.',
      organisation: 'Organisation',
      organisationHint: 'The name in dev.azure.com/your-organisation.',
      azureHint: 'Needs Code, Pull Request Threads and Work Items, read and write.',
      host: (kind: string) =>
        kind === 'github' ? 'GitHub' : kind === 'azure' ? 'Azure DevOps' : 'GitLab',
      hosted: { self: 'Self-managed', com: 'GitLab.com' },
      url: 'Instance URL',
      token: 'Personal access token',
      tokenHint: 'Needs the api scope. Saved in your system keychain.',
      ca: 'Custom CA (optional)',
      caPlaceholder: 'A .pem file, for a private certificate authority',
      browse: 'Browse',
      connect: 'Connect',
      signedInAs: (name: string) => `Signed in as ${name}`,
      checking: 'Checking the connection…',
      reached: (host: string, ms: number) => `Reached ${host} in ${ms} ms`,
      tls: (how: string) => `TLS verified with ${how}`,
      version: (version: string, edition: string) =>
        `GitLab ${version}${edition ? `, ${edition}` : ''}`,
      scopes: (list: string) => `Scopes: ${list}`,
      expires: (date: string) => `expires ${date}`,
      neverExpires: 'does not expire'
    },
    repos: {
      eyebrow: '2 of 5 · Repositories',
      title: 'Find your local clones',
      subtitle:
        'Point Kensa at the folders where you keep code. It matches each clone to its project, so you can open a review in your clone and see your unpushed commits.',
      addFolder: 'Add folder',
      pick: 'Choose a folder with your clones',
      remove: 'Remove folder',
      searching: 'Looking for clones…',
      none: 'No clones found in these folders.',
      local: 'local',
      skip: 'Skip',
      add: (count: number) => `Add ${count} ${count === 1 ? 'repository' : 'repositories'}`
    },
    preferences: {
      eyebrow: '3 of 5 · Preferences',
      title: 'Make it yours',
      subtitle: 'You can change any of this later in Settings.',
      theme: 'Theme',
      diffs: 'Diffs',
      editor: 'Open files in',
      editorHint: 'Used by Open in editor. It must be on your PATH.'
    },
    alerts: {
      eyebrow: '4 of 5 · Alerts and AI',
      title: 'Alerts and AI',
      subtitle: 'Both are optional. Every switch here is also in Settings.',
      notify: 'Tell me about',
      aiTitle: 'Use AI in reviews',
      aiHint: 'Bring your own model for guides and summaries. Off until you turn it on.',
      aiNext: 'Pick the model and add a key later under Settings, AI.'
    },
    intro: {
      title: 'Welcome to Kensa',
      skip: 'Skip intro'
    },
    flags: {
      eyebrow: '5 of 5 · Flags',
      title: 'Choose what gets flagged',
      subtitle:
        'Flags put the files that need a careful read at the top of a review: auth code, migrations, CI changes. Turn off any that do not matter to you.',
      finish: 'Finish'
    },
    ready: {
      title: "You're all set.",
      body: (hosts: number, repos: number) =>
        `Connected to ${hosts} ${hosts === 1 ? 'host' : 'hosts'} with ${repos} local ${repos === 1 ? 'repo' : 'repos'}. Loading your review requests now.`,
      open: 'Open my inbox'
    },
    runAgain: 'Run setup again',
    devFlag: 'onboarding'
  },
  clone: {
    title: 'Clone a repository',
    description:
      'Pick one from a connected host, or paste an address. Kensa adds it to your local repos.',
    host: 'Host',
    search: 'Search your repositories',
    searching: 'Searching…',
    owner: 'Account or organisation',
    ownerLabel: 'Owner',
    allOwners: (count: number) => `All ${count} organisations`,
    none: 'No repositories found.',
    address: 'Address',
    folder: 'Clone into',
    folderPlaceholder: 'A folder for your code',
    browse: 'Browse',
    pickFolder: 'Choose where to clone',
    clone: 'Clone',
    cloning: 'Cloning…',
    open: 'Clone a repository'
  }
} as const;
