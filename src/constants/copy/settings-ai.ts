export const SETTINGS_AI_COPY = {
  ai: {
    title: 'AI',
    description: 'Bring your own model. Kensa asks it only when you press a button for it.',
    enable: 'Use AI in reviews',
    enableHint: 'Off until you turn it on. Each feature below has its own switch.',
    provider: 'Where the model runs',
    providerHint: 'An API with your own key, or a coding agent you already use.',
    providers: {
      anthropic: 'Anthropic API',
      openai: 'OpenAI-compatible API',
      'claude-code': 'Claude Code',
      codex: 'Codex'
    },
    agent: 'Agent on this computer',
    agentFound: (version: string) =>
      `Found${version ? ` · ${version}` : ''}. It runs read-only in an empty folder.`,
    agentMissing: 'Not found on your PATH. Install it and sign in there, then come back.',
    key: 'API key',
    keySaved:
      'Saved in your system keychain. It never leaves this computer except to the model service.',
    keyNeeded: 'Paste a key. It goes in your system keychain.',
    keyOptional: 'Optional for a local model. Paste one if your endpoint asks for it.',
    saveKey: 'Save key',
    removeKey: 'Remove',
    baseUrl: 'Endpoint',
    baseUrlHint:
      'Any service that speaks the OpenAI chat API: OpenAI, OpenRouter, a local Ollama, your own gateway.',
    model: 'Model',
    modelHint: 'The name your service gives the model.',
    modelAgentHint: "Leave empty to use the agent's own default.",
    otherModel: 'Another model…',
    modelPlaceholder: 'Model name',
    modelDefault: 'Default',
    structured: 'Structured output',
    structuredHint:
      'How Kensa asks for answers it must read, such as the guide, the review and the pull request text. Automatic uses what your provider enforces: a tool call, a JSON schema or the schema flag of an agent. Prompt only asks in words, for a provider that misbehaves.',
    structuredOptions: { automatic: 'Automatic', prompt: 'Prompt only' },
    test: 'Test it',
    testHint: 'Sends one short question and shows the answer.',
    testing: 'Asking…',
    testOk: (reply: string) => `It answered: ${reply}`,
    testButton: 'Send a test',
    testSystem: 'You answer in as few words as you can.',
    testPrompt: 'Reply with the single word OK.',
    autoGuide: 'Draft guides automatically',
    autoGuideHint:
      'Writes the guide when a request arrives (or only when you open it, if you pick that), and edits it when the request is pushed to. An edit sends only the new push, so it costs much less than a fresh draft. This uses your model, so it costs tokens.',
    autoOptions: {
      off: 'Off',
      open: 'When I open a request',
      review: 'Requests I review',
      all: 'Every open request'
    },
    features: {
      guide: {
        title: 'Guided review',
        hint: 'Drafts review steps from the commits and the diff. Without AI, the steps are the commits.'
      },
      summary: {
        title: 'Merge request summary',
        hint: 'Two sentences on the overview: what changed and why.'
      },
      review: {
        title: 'Code review',
        hint: 'Reads the diff and a few related parts of the code, and lists what looks wrong. Each finding is checked against the file, and nothing is posted unless you choose to.'
      },
      jobs: {
        title: 'Explain a failed job',
        hint: 'Reads the end of a failed job log and says what most likely broke.'
      },
      prDescription: {
        title: 'Pull request description',
        hint: 'Writes the title and description of a new pull request from the commits and the diff, filling in your template. You review it before anything is created.'
      },
      conflicts: {
        title: 'Suggest a conflict resolution',
        hint: 'Suggests how to merge one conflict. It sees only that conflict with a few lines around it, never a whole file. You read the suggestion and apply it with a click.'
      },
      judge: {
        title: 'Judge review comments',
        hint: 'Reads a comment next to the code it points at and says if it looks valid, already fixed or a nit. It can draft a reply. Nothing is posted unless you choose to.'
      },
      checks: {
        title: 'Explain a failed hook or push',
        hint: 'Reads the end of the output of a failed commit or push, with a few lines of code around each reported error, and suggests a fix. Paths and secrets are trimmed first.'
      }
    },
    rules: [
      {
        title: 'Flags stay rules',
        body: 'A model never decides what gets flagged. Flags come from your path and pattern rules.'
      },
      {
        title: 'It never posts',
        body: 'Everything it writes is a draft or a note on screen. Posting is always your click, as you.'
      },
      {
        title: 'It is labelled',
        body: 'Anything a model wrote carries a spark and the model name, and you can dismiss it.'
      },
      {
        title: 'What is sent',
        body: 'The merge request title, description, commit messages and diff, cut to a size limit. Never your host tokens.'
      }
    ]
  },
  flags: {
    import: 'Import .kensa.yml',
    export: 'Export',
    importMode: 'When importing',
    importAdd: 'Add to my rules',
    importReplace: 'Replace my rules',
    importFailed: 'Could not read that file',
    hits: (count: number) =>
      count === 0
        ? 'no matches in 30 days'
        : `${count} ${count === 1 ? 'request' : 'requests'} in 30 days`,
    columns: { rule: 'Rule', severity: 'Severity', hits: 'Hits' },
    hitsShort: (count: number) => `${count} in 30 d`,
    footnote:
      'Rules can live in your repo as .kensa.yml, so they are reviewed like code. Hits count the merge requests a rule matched in the last 30 days.',
    title: 'Flag rules',
    description:
      'A flag marks a review request that touches code needing extra care, and names the rule that matched. Rules run on the requests you are asked to review.',
    new: 'New rule',
    edit: 'Edit',
    delete: 'Delete rule',
    empty: 'No rules yet.',
    dialogTitle: 'Flag rule',
    dialogBody: 'Name it for what it protects, so the flag explains itself.',
    name: 'Name',
    kind: 'Matches',
    kinds: { paths: 'File paths', large: 'Large change' },
    severity: 'Severity',
    severities: { review: 'Review closely', block: 'Blocks merge', 'heads-up': 'Heads-up' },
    patterns: 'Patterns, one per line',
    patternsHint:
      '** crosses folders, * stays in one. A pattern with no slash matches in any folder.',
    threshold: 'Changed lines',
    thresholdHint: 'Tests, dependencies and generated files do not count.',
    largeHint: (lines: number) =>
      `over ${lines} changed lines outside tests, lockfiles and generated files`,
    save: 'Save rule'
  },
  categories: {
    behavior: 'What the review does with these files',
    behaviors: { show: 'Show as normal', collapse: 'Start folded', hide: 'Hide until asked' },
    title: 'File categories',
    description:
      'Groups files so large-change rules can skip tests, lockfiles and generated code. The changes list labels them.',
    names: {
      tests: { title: 'Tests', hint: 'Not counted as a large change' },
      dependencies: { title: 'Dependencies', hint: 'Lockfiles, not counted' },
      generated: { title: 'Generated', hint: 'Not counted' },
      binaries: { title: 'Binaries', hint: 'Counted by size only' }
    }
  }
} as const;
