export const VIEWERS_COPY = {
  editor: {
    placeholder: 'Write in markdown, or drop a file here.',
    bold: 'Bold',
    italic: 'Italic',
    code: 'Code',
    bulletList: 'Bulleted list',
    numberedList: 'Numbered list',
    quote: 'Quote',
    table: 'Insert a table',
    attach: 'Attach a file',
    mention: 'Mention someone',
    mentionHeading: 'People',
    uploading: 'Uploading…',
    uploadFailed: 'Could not upload the file',
    imageUnavailable: 'Image unavailable',
    editorGone: 'The editor closed before the upload finished',
    tableTools: {
      label: 'Table tools',
      rowAbove: 'Add a row above',
      rowAboveShort: 'Above',
      rowBelow: 'Add a row below',
      rowBelowShort: 'Below',
      columnBefore: 'Add a column to the left',
      columnBeforeShort: 'Left',
      columnAfter: 'Add a column to the right',
      columnAfterShort: 'Right',
      deleteRow: 'Delete this row',
      rowShort: 'Row',
      deleteColumn: 'Delete this column',
      headerRow: 'Turn the header row on or off',
      headerShort: 'Header',
      image: 'Put a picture in this cell',
      imageShort: 'Picture',
      deleteTable: 'Delete the table'
    }
  },
  uploads: {
    unsupported: (host: string) => `${host} does not take files from Kensa yet.`,
    tooBig: (mb: number) => `That file is too big. The limit here is ${mb} MB.`,
    uploadingNamed: (names: string[]) =>
      names.length === 1 ? `Uploading ${names[0]}…` : `Uploading ${names.length} files…`,
    githubOff:
      'GitHub has no API for attachments. Kensa can store the file in your repository instead.',
    githubAsk:
      'GitHub has no API for attachments. Kensa can store the file in a branch of your repository instead, and link to it. People who read the comment need access to the repository.',
    githubEnable: 'Store uploads in the repository',
    githubDismiss: 'Not now',
    githubBranch: (branch: string) => `Files go to the ${branch} branch under kensa/.`,
    dropHere: 'Drop to attach',
    shellOnly: 'Choose a file in the Kensa app.'
  },
  lightbox: {
    title: 'Image',
    previous: 'Previous image',
    next: 'Next image',
    full: 'Full size',
    fit: 'Fit',
    download: 'Download',
    copyLink: 'Copy link',
    close: 'Close',
    copied: 'Link copied',
    copyFailed: 'Could not copy the link',
    saved: 'Saved'
  },
  editorOpen: {
    failed: 'Could not open the editor',
    names: { code: 'VS Code', cursor: 'Cursor', zed: 'Zed', custom: 'your editor' },
    openIn: (name: string) => `Open in ${name}`,
    openFolder: 'Open folder',
    openOnGithub: 'Open on GitHub',
    openOnGitlab: 'Open on GitLab',
    openOnRemote: 'Open on the remote',
    copyPath: 'Copy path',
    openFile: (name: string) => `Open file in ${name}`
  },
  imageDiff: {
    loading: 'Loading the pictures…',
    unavailable:
      'This file could not be previewed. It may be too large. You can still download it.',
    before: 'Before',
    after: 'After',
    slider: 'Drag to compare before and after',
    fade: 'Fade between before and after',
    modes: {
      swipe: 'Swipe',
      side: 'Side by side',
      fade: 'Fade',
      before: 'Before',
      after: 'After'
    },
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomReset: 'Fit to view',
    zoomLevel: (percent: number) => `${percent}%`,
    videoFailed: 'This video cannot be played here. You can still download it.',
    help: 'Keyboard shortcuts',
    helpClose:
      'Keys work while the pointer is over the viewer or it has focus. Esc or ? closes this.'
  },
  media: {
    download: 'Download',
    downloadBefore: 'Download before',
    downloadAfter: 'Download after',
    downloadOne: (side: string) => `Download ${side}`,
    downloading: 'Saving…',
    saved: (name: string, size: string) => `Saved ${name} (${size})`,
    saveFailed: 'Could not save the file.',
    showInFolder: 'Show in folder',
    revision: (label: string) => `at ${label}`,
    tooBig: 'This file is too large to preview. Download it to open it.',
    keysTitle: 'Media shortcuts',
    keys: {
      video: [
        ['Space, K', 'Play or pause'],
        ['← →', 'Back or forward 5 seconds'],
        ['Shift ← →, J L', 'Back or forward 10 seconds'],
        ['↑ ↓', 'Volume'],
        ['M', 'Mute'],
        ['F', 'Full screen'],
        [', .', 'Step one frame when paused'],
        ['0 to 9', 'Jump to 0 to 90 percent'],
        ['< >', 'Slower or faster'],
        ['Home, End', 'Start or end'],
        ['D', 'Download']
      ],
      image: [
        ['← →, [ ]', 'Swipe, side by side, fade, before, after'],
        ['+ −', 'Zoom in or out'],
        ['0', 'Fit to view'],
        ['← ↑ → ↓', 'Move around when zoomed'],
        ['D', 'Download the after picture'],
        ['Shift D', 'Download the before picture']
      ]
    }
  },
  diffView: {
    failedTitle: 'Could not draw this diff',
    failedHint: 'The lines of this file did not fit its changes. The rest of the page still works.',
    patchFailed: 'Could not read this patch.',
    showPatch: 'Show raw patch',
    hidePatch: 'Hide raw patch',
    copyPatch: 'Copy patch',
    patchCopied: 'Patch copied',
    report: 'Report',
    reportCopied: 'Details copied. Paste them into the issue that opens.',
    noPatch: 'The patch of this file is not available.'
  },
  stat: {
    views: {
      implementation: 'Implementation',
      total: 'Total',
      tests: 'Tests'
    },
    categories: {
      changes: 'Implementation',
      tests: 'Tests',
      dependencies: 'Dependencies',
      generated: 'Generated',
      binaries: 'Binaries'
    },
    files: (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`,
    biggest: 'Biggest changes',
    switchTo: (name: string) => `Click to switch to ${name}`,
    onlyOne: 'Every changed file counts as implementation.',
    alsoFilter: 'Also filter the Changes tab',
    alsoFilterHint: 'Show only the files that the line count is showing.',
    aria: (view: string, added: number, removed: number) =>
      `${view}: ${added} lines added, ${removed} lines removed`
  },
  diffFind: {
    label: 'Find in the diff',
    placeholder: 'Find in the diff',
    matchCase: 'Match case',
    wholeWord: 'Whole word',
    regex: 'Regular expression',
    previous: 'Previous match',
    next: 'Next match',
    close: 'Close',
    allFiles: 'All files',
    thisFile: 'This file',
    none: 'No results',
    invalid: 'Invalid pattern',
    position: (at: number, total: number, capped: boolean) =>
      `${at} of ${total}${capped ? '+' : ''}`,
    command: 'Find in the diff'
  },
  pageFind: {
    label: 'Find on the page',
    placeholder: 'Find on the page'
  }
} as const;
