export const GIT_CHECKS_COPY = {
  gitChecks: {
    ops: { commit: 'Commit', push: 'Push', pull: 'Pull' },
    running: {
      commit: 'Committing…',
      push: 'Pushing…',
      pull: 'Pulling…',
      stoppedHint: 'Hooks can take a while. Kensa waits as long as they keep printing.'
    },
    waiting: 'Waiting for output…',
    showOutput: 'Show output',
    hideOutput: 'Hide output',
    elapsed: (time: string) => `${time} elapsed`,
    took: (time: string) => `took ${time}`,
    outcome: {
      passed: { commit: 'Committed', push: 'Pushed', pull: 'Up to date' },
      cancelled: 'Cancelled. Hooks that were running were stopped.',
      timedOut: (seconds: number) =>
        seconds >= 60
          ? `Stopped: nothing was printed for ${Math.round(seconds / 60)} min. A hook may be stuck.`
          : `Stopped: nothing was printed for ${seconds} s. A hook may be stuck.`,
      failed: 'Failed',
      exit: (code: number) => `exit code ${code}`,
      couldNotStart: 'Git could not start'
    },
    kinds: {
      hook: {
        title: (hook: string | null, op: string) =>
          hook ? `The ${hook} hook stopped this ${op}` : `A hook stopped this ${op}`,
        body: {
          commit: 'The commit was not made. Your message is kept in the box.',
          push: 'Nothing was pushed.',
          pull: 'The pull did not finish.'
        }
      },
      rejected: {
        title: 'The remote has newer commits',
        body: 'Someone pushed to this branch after you last pulled. Pull their commits first, then push again.'
      },
      noUpstream: {
        title: 'This branch is not on the remote yet',
        body: 'Git does not know where to push it. Set the upstream: the branch is published and tracked from then on.'
      },
      auth: {
        title: 'The remote did not accept your sign-in',
        body: 'Git could not authenticate. Check the token or SSH key that your Git credential manager holds for this remote, then try again.'
      },
      protected: {
        title: 'The branch is protected',
        body: 'The remote does not allow a direct push to this branch. Push to a new branch and open a pull request instead.'
      },
      conflict: {
        title: 'The changes conflict',
        body: 'Git could not combine the two sets of changes. Kensa stopped it, so the repository is as it was.'
      },
      diverged: {
        title: 'Both sides have new commits',
        body: 'A fast-forward is not possible. Pulling with rebase puts your commits on top of theirs.'
      },
      nothingToCommit: {
        title: 'There is nothing to commit',
        body: 'No staged changes were found. Stage a file and try again.'
      },
      identity: {
        title: 'Git does not know who you are',
        body: 'Git needs a name and an email for the commit. Run these once in a terminal, with your own details:'
      },
      lock: {
        title: 'Another git command is running',
        body: 'Git keeps a lock file while it works. Close other tools that use this repo. If none is running, a crash left the file behind and it can be deleted: .git/index.lock'
      },
      network: {
        title: 'The remote could not be reached',
        body: 'Check your network or VPN, then try again.'
      },
      other: {
        title: 'Git could not finish this',
        body: 'Read the output below. The first line with "error" or "fatal" usually says why.'
      }
    },
    identityCommands:
      'git config --global user.name "Your Name"\ngit config --global user.email "you@example.com"',
    missingCommand: (name: string) =>
      `The hook could not find “${name}”. Kensa runs hooks with your saved PATH. If you installed it after Kensa started, restart Kensa. If it is installed per project, check the hook script.`,
    steps: 'Steps',
    problems: (errors: number, warnings: number) =>
      `${errors} ${errors === 1 ? 'error' : 'errors'}${warnings > 0 ? `, ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}` : ''}`,
    openAt: 'Open in editor',
    hookChanged: (count: number) =>
      `The hooks changed ${count} ${count === 1 ? 'file' : 'files'} that were staged. The staged version is the old one.`,
    actions: {
      rerun: 'Run again',
      cancel: 'Cancel',
      copyOutput: 'Copy output',
      copied: 'Copied',
      close: 'Close',
      collapse: 'Collapse',
      expand: 'Expand',
      stageAndRerun: (count: number) =>
        `Stage ${count} changed ${count === 1 ? 'file' : 'files'} and run again`,
      skipHooks: 'Skip hooks once…',
      pullThenPush: 'Pull and push again',
      pullRebaseThenPush: 'Pull with rebase and push again',
      pullRebase: 'Pull with rebase',
      setUpstream: 'Set upstream and push',
      forceLease: 'Force push with lease…',
      openPullRequest: 'Open in browser',
      raiseTimeout: 'Change the time limit',
      explain: 'Explain and suggest a fix',
      explaining: 'Reading the output…',
      explainAgain: 'Explain again'
    },
    confirm: {
      skipTitle: (op: string) => `Skip the hooks for this ${op}?`,
      skipBody: (op: string, hooks: string[]) =>
        `Git will run this ${op} with --no-verify. ${hooks.length > 0 ? `These hooks are skipped: ${hooks.join(', ')}. ` : ''}Checks that your team or CI runs later can still fail. Next time the hooks run again.`,
      skipConfirm: 'Skip hooks',
      forceTitle: 'Force push with lease?',
      forceBody:
        'This replaces the remote branch with yours. Git refuses if someone pushed after your last fetch, so their work cannot be lost by accident. Other people who use this branch will have to update theirs.',
      forceConfirm: 'Force push',
      cancel: 'Cancel'
    },
    pushed: {
      commits: (count: number, remote: string, branch: string) =>
        count > 0
          ? `Pushed ${count} ${count === 1 ? 'commit' : 'commits'} to ${remote}/${branch}.`
          : `Pushed ${remote}/${branch}. It was already up to date.`,
      newBranch: 'This is a new branch on the remote.',
      setUpstream: (remote: string, branch: string) => `${branch} now tracks ${remote}/${branch}.`
    },
    committed: (sha: string) => `Committed ${sha}.`,
    after: {
      title: 'After the commit',
      hint: 'These hooks ran after the commit was made. They cannot stop it.'
    },
    ai: {
      written: (model: string) => `Written by ${model}`,
      failed: 'Could not get an explanation',
      copy: 'Copy',
      copied: 'Copied'
    },
    popover: {
      button: 'Checks',
      title: 'Hooks and checks',
      none: 'This repo has no hooks. Commit and push run straight away.',
      beforeCommit: 'Before a commit',
      beforePush: 'Before a push',
      afterCommit: 'After a commit',
      other: 'Other hooks',
      notExecutable: 'Not executable, so git skips it',
      lintStaged: 'lint-staged runs on the staged files',
      preCommitIds: (ids: string[]) =>
        `pre-commit framework: ${ids.slice(0, 8).join(', ')}${ids.length > 8 ? '…' : ''}`,
      panel: 'Show the checks panel',
      panelAlways: 'Always',
      panelFailure: 'Only on failure',
      skipDefault: 'Skip hooks for this repo',
      skipDefaultHint:
        'Runs every commit and push with --no-verify. Turn this on only if you run the checks yourself.',
      settings: 'More in Settings'
    },
    notify: {
      done: { commit: 'Commit finished', push: 'Push finished', pull: 'Pull finished' },
      failed: { commit: 'Commit failed', push: 'Push failed', pull: 'Pull failed' }
    },
    settings: {
      title: 'Hooks and checks',
      hint: 'What Kensa does when a commit or push runs your hooks.',
      timeout: 'Stop a hook that prints nothing for',
      timeoutHint: 'A hook that keeps printing is never stopped. 0 means never.',
      minutes: 'min',
      noVerify: 'Skip hooks by default',
      noVerifyHint:
        'Runs every commit and push with --no-verify. Hooks exist to catch problems, so leave this off unless you run the checks another way.',
      panel: 'Show the checks panel',
      panelHint: 'While a commit or push runs. A failure always shows it.',
      always: 'Always',
      failure: 'Only on failure',
      panelWhen: 'Show the push and pull panel',
      panelWhenHint:
        'Only when hooks run shows it for runs with pre-commit or pre-push checks. A failure always shows it.',
      whenHooks: 'Only when hooks run',
      whenAlways: 'Always',
      pushSound: 'Play a sound when a push succeeds',
      pushSoundHint:
        'Pushes that run checks can take a minute, so you can look away. It uses the sound chosen under Notifications and stays quiet while paused or in quiet hours.',
      soundOff: 'Off',
      soundChecks: 'When checks ran',
      soundAlways: 'Every push'
    }
  }
} as const;
