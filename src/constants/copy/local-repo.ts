export const LOCAL_REPO_COPY = {
  localRepo: {
    fileMoved: (from: string, to: string) => `Moved from ${from} to ${to} with no other changes.`,
    section: 'Local repositories',
    add: 'Add local repository',
    addEllipsis: 'Add local repository…',
    pickTitle: 'Choose a git repository',
    remove: 'Remove from Kensa',
    more: 'Repository options',
    errorTitle: 'Could not add the repository',
    actionFailed: 'Git could not finish that',
    tabs: { changes: 'Changes', history: 'History', branches: 'Branches', preview: 'Preview' },
    preview: {
      noBranch: 'Check out a branch to preview what a push and a request would show.',
      against: (base: string) => `Compared with ${base}`,
      noBase: 'No base branch was found, so there is nothing to compare with.',
      pushTitle: 'Push',
      nothingToPush: 'Everything on this branch is on the host already.',
      notPublished: (count: number) =>
        `Not on the host yet. A push publishes the branch with ${count} ${count === 1 ? 'commit' : 'commits'}.`,
      willPush: (count: number, upstream: string) =>
        `${count} ${count === 1 ? 'commit goes' : 'commits go'} to ${upstream}.`,
      uncommitted: (count: number) =>
        `${count} uncommitted ${count === 1 ? 'change is' : 'changes are'} not part of a push.`,
      requestTitle: 'Request',
      summary: (commits: number, files: number) =>
        `${commits} ${commits === 1 ? 'commit' : 'commits'} changing ${files} ${files === 1 ? 'file' : 'files'}.`,
      behind: (count: number, base: string) =>
        `${count} ${count === 1 ? 'commit' : 'commits'} on ${base} are not in this branch yet.`,
      flagsTitle: 'Flags',
      noFlags: 'No flag rule matches these changes.',
      fileCount: (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`,
      open: 'Open a request…',
      reviewRun: 'Review changes with AI',
      reviewIntro: (branch: string, base: string) =>
        `Changes of the branch ${branch} compared with ${base}. They are not on the host yet.`
    },
    resizeList: 'Resize the file list',
    toolbar: {
      currentBranch: 'Current branch',
      detached: 'Detached HEAD',
      newBranch: 'New branch…',
      branchPlaceholder: 'Find a branch…',
      noBranches: 'No branches match.',
      local: 'Local',
      remote: 'On the remote',
      current: 'Current',
      deleteBranch: 'Delete branch',
      push: 'Push',
      publish: 'Publish branch',
      pushed: 'Pushed',
      pull: 'Pull',
      fetch: 'Fetch',
      fetching: 'Fetching…',
      pulling: 'Pulling…',
      pushing: 'Pushing…',
      nothingToPush: 'Nothing to push',
      nothingToPull: 'Nothing to pull',
      createPr: 'Create pull request',
      noRemote: 'This repo has no remote to open a pull request on.',
      behind: (count: number) => `${count} behind`,
      ahead: (count: number) => `${count} ahead`
    },
    branches: {
      command: 'Compare branches with their base',
      title: 'Branches',
      refresh: 'Refresh branches',
      refreshing: 'Refreshing…',
      empty: 'This repository has no branches yet. Make a commit first.',
      noMatches: 'No branches match these filters.',
      loading: 'Reading branches…',
      pick: 'Pick a branch to see everything it changes at once.',
      detached: 'HEAD is detached, so no branch is checked out.',
      noBase: 'No main or master branch was found, so branches cannot be compared.',
      noBaseRow: 'No base',
      sort: { label: 'Sort', recent: 'Recent', changes: 'Most changes', ahead: 'Most ahead' },
      hideMerged: 'Hide merged',
      hideRemote: 'Hide remote-tracking',
      showMore: (rest: number) => `Show more (${rest} left)`,
      showing: (shown: number, total: number) => `${shown} of ${total} branches`,
      merged: 'Merged',
      current: 'Current',
      remote: 'Remote',
      against: (base: string) => `Compared with ${base}`,
      ahead: (count: number) => `${count} ahead`,
      behind: (count: number) => `${count} behind`,
      lastCommit: (author: string, when: string) => `${author} · ${when}`,
      history: 'Show branch history',
      diffTitle: (name: string, base: string) => `${name} against ${base}`,
      loadingDiff: 'Reading the changes…',
      noChanges: 'This branch adds nothing to its base.',
      filterFiles: 'Filter files…',
      noFiles: 'No files match.',
      deleteFromRemote: 'Delete from remote…',
      remoteDelete: {
        title: 'Delete this branch from the remote?',
        body: (name: string) =>
          `This removes ${name} from the remote for everyone. Commits only on that branch can be lost. Kensa runs this command:`,
        confirm: 'Delete from remote',
        cancel: 'Cancel'
      },
      cleanUp: {
        open: 'Clean up branches whose remote is gone',
        title: 'Clean up local branches',
        description:
          'These local branches track a remote branch that no longer exists. Fetch first to update the list. Kensa deletes the ones you tick with git branch -d, which keeps branches that are not merged.',
        empty: 'No local branch has lost its remote.',
        current: 'Checked out',
        selectAll: 'Select all',
        delete: (count: number) => `Delete ${count} ${count === 1 ? 'branch' : 'branches'}`,
        close: 'Close',
        refused: (count: number) =>
          `Git kept ${count} ${count === 1 ? 'branch' : 'branches'} because ${count === 1 ? 'it is' : 'they are'} not fully merged. The remote branch is gone, so a squash merge can leave this state. Check that the work is safe, then delete with force.`,
        force: 'Force delete',
        failed: (name: string, message: string) => `${name}: ${message}`
      }
    },
    stash: {
      title: 'You have uncommitted changes',
      body: (branch: string) =>
        `Git cannot switch to ${branch} without overwriting them. Kensa can set them aside in a stash first. Your work stays safe in the stash list.`,
      confirm: 'Stash and switch',
      cancel: 'Cancel',
      message: (branch: string) => `Kensa: before switching to ${branch}`
    },
    deleteBranchConfirm: {
      title: 'Delete this branch?',
      body: (name: string) =>
        `Kensa will delete ${name}. Git refuses if it has commits that are not merged.`,
      confirm: 'Delete',
      cancel: 'Cancel'
    },
    newBranch: {
      title: 'New branch',
      description: 'Kensa creates the branch from the commit you are on and switches to it.',
      placeholder: 'feat/my-change',
      from: (branch: string) => `Starting from ${branch}`,
      create: 'Create branch',
      cancel: 'Cancel'
    },
    changes: {
      filter: 'Filter files…',
      staged: 'Staged changes',
      stagedTag: 'Staged',
      unstaged: 'Changes',
      stageAll: 'Stage all',
      unstageAll: 'Unstage all',
      stage: 'Stage file',
      unstage: 'Unstage file',
      discard: 'Discard changes',
      empty: 'No changes. The working tree is clean.',
      pickFile: 'Pick a file to see its changes.',
      binary: 'This file cannot be shown as text.',
      status: {
        added: 'Added',
        modified: 'Modified',
        deleted: 'Deleted',
        renamed: 'Renamed',
        untracked: 'New',
        conflicted: 'Conflict'
      }
    },
    commit: {
      workItems: {
        label: 'Work items',
        add: 'Link a work item',
        remove: (id: number) => `Unlink work item ${id}`,
        fromBranch: 'The branch name mentions this work item.'
      },
      stagesAll: (count: number) =>
        `Nothing is staged, so this commits all ${count} ${count === 1 ? 'change' : 'changes'}.`,
      summary: 'Summary (required)',
      description: 'Description',
      coAuthors: 'Co-authors',
      addCoAuthor: 'Add co-author',
      findPerson: 'Name, username or email…',
      searching: 'Searching your hosts…',
      inRepo: 'In this repo',
      onHosts: 'On your hosts',
      addTyped: (person: string) => `Add ${person}`,
      noPeople: 'No one matches.',
      removeCoAuthor: 'Remove co-author',
      button: (branch: string) => `Commit to ${branch}`,
      buttonDetached: 'Commit'
    },
    ignore: {
      thisFile: (name: string) => `This file (${name})`,
      folder: (folder: string) => `The folder ${folder}`,
      extension: (extension: string) => `All ${extension} files`,
      extensionInFolder: (extension: string, folder: string) =>
        `All ${extension} files in ${folder}`,
      theseFiles: (count: number) => `These ${count} files`,
      theirFolders: (count: number) => (count === 1 ? 'Their folder' : `Their ${count} folders`),
      theirExtensions: (list: string) => `Every file with ${list}`
    },
    contextMenu: {
      stage: (count: number) => (count === 1 ? 'Stage file' : `Stage ${count} files`),
      unstage: (count: number) => (count === 1 ? 'Unstage file' : `Unstage ${count} files`),
      discard: (count: number) =>
        count === 1 ? 'Discard changes…' : `Discard changes to ${count} files…`,
      ignore: 'Add to .gitignore',
      copyPath: 'Copy path',
      copyPaths: (count: number) => `Copy ${count} paths`,
      reveal: 'Show in folder'
    },
    discardConfirm: {
      title: 'Discard changes?',
      body: (target: string) =>
        `Kensa will throw away the changes to ${target}. You cannot undo this.`,
      bodyMany: (count: number) =>
        `Kensa will throw away the changes to ${count} files. You cannot undo this.`,
      confirm: 'Discard',
      cancel: 'Cancel'
    },
    history: {
      workItems: {
        title: 'Work items',
        link: 'Link to work item',
        linkTitle: 'Link to a work item',
        pushed: 'The commit is pushed, so the link is saved on the work item.',
        unpushed:
          'The commit is not pushed yet, so Azure cannot link it. #id is added to the message instead, and Azure links it when you push.',
        pushFirst: 'Push this commit to link it, or write #id in its message.',
        unlink: (key: string) => `Unlink ${key}`,
        fromMessage: 'Named in the commit message'
      },
      editTitle: 'Edit commit message',
      editBody:
        'Changes the message of your last commit. It has not been pushed, so nobody else has it.',
      editSave: 'Save message',
      menu: {
        copyHash: 'Copy commit hash',
        copyMessage: 'Copy message',
        editMessage: 'Edit message…',
        linkWorkItem: 'Link to work item…',
        undo: 'Undo this commit (keep the changes)',
        compare: 'Compare with HEAD…',
        branchHere: 'Create branch here…',
        checkout: 'Check out this commit…',
        cherryPick: 'Cherry-pick onto this branch…',
        revert: 'Revert this commit…',
        reset: 'Reset branch to here',
        resetSoft: 'Soft: keep changes staged',
        resetMixed: 'Mixed: keep changes unstaged',
        resetHard: 'Hard: discard all changes…'
      },
      search: 'Search by message, author, hash or branch',
      fetch: 'Fetch',
      fetching: 'Fetching…',
      fetchHint: 'Download what others have pushed, so their commits show here.',
      jumpToHead: 'Jump to the commit you are on',
      noMatch: 'No commits match.',
      filters: {
        title: 'Filter the history',
        button: 'Filters',
        message: 'Message',
        messagePlaceholder: 'Words in the message',
        author: 'Author',
        authorPlaceholder: 'Name or email',
        path: 'File',
        pathPlaceholder: 'src/app.ts',
        pathHint: 'Follows the file across renames.',
        since: 'From',
        until: 'To',
        scope: 'Branches',
        scopeAll: 'All branches',
        scopeCurrent: 'This branch',
        clear: 'Clear filters',
        chip: {
          query: (value: string) => `Message: ${value}`,
          author: (value: string) => `Author: ${value}`,
          path: (value: string) => `File: ${value}`,
          since: (value: string) => `From ${value}`,
          until: (value: string) => `To ${value}`,
          scope: 'This branch only'
        },
        remove: (label: string) => `Remove filter ${label}`,
        fileHistory: 'Show history of this file'
      },
      actions: {
        cancel: 'Cancel',
        dirty:
          'You have uncommitted changes. Commit or stash them first, so nothing gets mixed up.',
        checking: 'Checking…',
        revert: {
          title: (sha: string) => `Revert ${sha}?`,
          body: 'Adds a new commit that undoes this one. History is not rewritten, so it is safe on a pushed commit.',
          files: (count: number) =>
            count === 1 ? 'Changes back 1 file' : `Changes back ${count} files`,
          merge:
            'This is a merge. The revert keeps the first parent, the branch it was merged into.',
          conflicts: 'Later changes touch the same lines, so the revert would conflict in:',
          unchecked:
            'This version of git cannot check for conflicts first. A conflict is undone, so nothing is left half done.',
          confirm: 'Revert'
        },
        cherryPick: {
          title: (sha: string) => `Cherry-pick ${sha}?`,
          body: (branch: string) =>
            `Applies this commit's changes as a new commit on ${branch}. A conflict is undone, so nothing is left half done.`,
          confirm: 'Cherry-pick'
        },
        branch: {
          title: 'Create a branch here',
          body: (sha: string) => `Starts a branch at ${sha} and switches to it.`,
          name: 'Branch name',
          placeholder: 'fix-login-redirect',
          confirm: 'Create branch'
        },
        checkout: {
          title: (sha: string) => `Check out ${sha}?`,
          body: 'Looks at this commit with no branch, which git calls a detached HEAD. Commits made there belong to no branch until you start one.',
          confirm: 'Check out'
        },
        reset: {
          title: (sha: string) => `Reset to ${sha}`,
          mode: 'How to reset',
          soft: 'Soft',
          mixed: 'Mixed',
          hard: 'Hard',
          softBody: 'The branch moves. Everything the dropped commits changed stays staged.',
          mixedBody: 'The branch moves. The changes stay in your files, unstaged.',
          hardBody:
            'The branch moves and your files match it. The changes of the dropped commits are gone.',
          dropped: (count: number) =>
            count === 0
              ? 'Nothing to drop. The branch is already here.'
              : count === 1
                ? 'Drops 1 commit from this branch.'
                : `Drops ${count} commits from this branch.`,
          lostChanges: 'You have uncommitted changes. A hard reset throws them away.',
          understand: 'I understand this cannot be undone',
          offBranch:
            'This commit is not on the branch you are on, so the branch cannot move there.',
          confirm: 'Reset',
          confirmHard: 'Reset and discard',
          pushedTitle: 'Some of these commits are pushed',
          pushedBody: (count: number) =>
            `${count === 1 ? '1 of the commits' : `${count} of the commits`} is on a remote branch. Others may have it. After this you would need a force push to publish the branch, and their copies would no longer match.`,
          pushedConfirm: 'Reset anyway',
          back: 'Back'
        },
        compare: {
          title: (sha: string) => `${sha} compared with HEAD`,
          body: 'What changes from that commit to the one you are on.',
          empty: 'No differences. The two commits hold the same files.',
          loading: 'Comparing…'
        }
      },
      footer: {
        commits: (count: number) =>
          count === 1 ? '1 commit' : `${count.toLocaleString()} commits`,
        notPushed: (count: number) => `${count} not pushed`,
        allPushed: 'All pushed',
        fetched: (age: string | null) =>
          age === null ? 'Never fetched' : age === 'now' ? 'Fetched just now' : `Fetched ${age} ago`
      },
      density: {
        toCompact: 'Show compact rows',
        toComfortable: 'Show comfortable rows'
      },
      moreRefs: (count: number) => `+${count} more`,
      mergeTag: 'Merge commit',
      loading: 'Reading history…',
      unpushedTag: 'unpushed',
      truncated: (count: number) => `Showing the latest ${count} commits.`,
      empty: 'No commits yet.',
      loadingCommit: 'Loading this commit…'
    },
    fileCount: (count: number) => (count === 1 ? '1 file' : `${count} files`)
  }
} as const;
