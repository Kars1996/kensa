export const SETTINGS_CONNECTIONS_COPY = {
  connections: {
    expires: (days: number) =>
      days < 0
        ? 'This token has expired'
        : days === 0
          ? 'This token expires today'
          : `This token expires in ${days} ${days === 1 ? 'day' : 'days'}`,
    title: 'Accounts & hosts',
    description:
      'The GitLab, GitHub and Azure DevOps accounts Kensa reads from. It only writes, such as a comment or an approval, when you click.',
    addGitlab: 'Add GitLab instance',
    addGithub: 'Add GitHub',
    addAzure: 'Add Azure DevOps',
    addConnection: 'Add a connection',
    addGithubDialog: {
      title: 'Connect GitHub',
      body: 'Kensa keeps the token in your system keychain and talks to github.com only.',
      token: 'Personal access token',
      tokenHint:
        'Create one under Settings, Developer settings. It needs read access to pull requests and repository contents.'
    },
    addAzureDialog: {
      title: 'Connect Azure DevOps',
      body: 'Kensa keeps the token in your system keychain and talks to dev.azure.com only.',
      organisation: 'Organisation',
      organisationHint:
        'The name in dev.azure.com/your-organisation. Pasting the address works too.',
      token: 'Personal access token',
      tokenHint:
        'Create one under User settings, Personal access tokens. It needs Code (read and write), Pull Request Threads (read and write), Work Items (read and write) and Build (read).'
    },
    empty: 'No hosts connected. Add GitLab, GitHub or Azure DevOps to start.',
    connected: 'Connected',
    checking: 'Checking…',
    recheck: 'Check again',
    replaceToken: 'Replace token',
    remove: 'Remove',
    selfManaged: (version: string) => `Self-managed ${version}`,
    polling: 'Check for changes',
    pollingFocused: 'Window open (seconds)',
    pollingBackground: 'In the background (seconds)',
    removeTitle: 'Remove this connection?',
    removeBody: (url: string) =>
      `Kensa deletes the token for ${url} from the keychain and the data it cached for that host.`,
    removeConfirm: 'Remove',
    cancel: 'Cancel',
    checkedOk: (version: string) => `Reachable. GitLab ${version}.`,
    add: {
      title: 'Add a GitLab instance',
      url: 'Instance URL',
      urlPlaceholder: 'gitlab.example.com',
      token: 'Personal access token',
      tokenHint:
        'Needs api and read_repository. Role Developer or higher on the groups you review.',
      tokenPlaceholder: 'glpat-…',
      ca: 'CA bundle (optional)',
      caHint:
        'A PEM file that your company CA signed. Kensa adds it to its trust. It never turns TLS checks off.',
      caPlaceholder: 'Path to a .pem file',
      browse: 'Browse…',
      connect: 'Connect',
      connecting: 'Connecting…',
      keychain:
        'The token is saved in your operating system keychain. It never touches the webview or the database.'
    },
    token: {
      title: 'Replace the token',
      description: 'Paste a new token. Kensa checks it before it replaces the old one.',
      save: 'Save token'
    }
  }
} as const;
