export type FlagSeverity = 'review' | 'block' | 'heads-up';

/** A rule that marks a change for extra care. It names itself and nothing more. */
export type FlagRule = {
  id: string;
  name: string;
  severity: FlagSeverity;
  /** `paths` matches file globs. `large` counts changed lines outside tests, dependencies and generated files. */
  kind: 'paths' | 'large';
  patterns: string[];
  /** For `large`: flag when more lines than this changed. */
  threshold: number;
  enabled: boolean;
};

export type FileCategoryId = 'tests' | 'dependencies' | 'generated' | 'binaries';

export type FileCategory = { id: FileCategoryId; patterns: string[] };

export const DEFAULT_FLAG_RULES: FlagRule[] = [
  {
    id: 'auth',
    name: 'Auth and sessions',
    severity: 'review',
    kind: 'paths',
    patterns: ['**/auth/**', '**/session*'],
    threshold: 0,
    enabled: true
  },
  {
    id: 'migrations',
    name: 'Database migrations',
    severity: 'review',
    kind: 'paths',
    patterns: ['**/migrations/**', '**/migrate/**'],
    threshold: 0,
    enabled: true
  },
  {
    id: 'ci',
    name: 'CI pipeline',
    severity: 'review',
    kind: 'paths',
    patterns: ['.gitlab-ci.yml', '.github/workflows/**'],
    threshold: 0,
    enabled: true
  },
  {
    id: 'dependencies',
    name: 'Dependency added or removed',
    severity: 'heads-up',
    kind: 'paths',
    patterns: ['package.json', 'Cargo.toml', 'go.mod', 'pyproject.toml', 'Gemfile'],
    threshold: 0,
    enabled: true
  },
  {
    id: 'large',
    name: 'Large change',
    severity: 'heads-up',
    kind: 'large',
    patterns: [],
    threshold: 400,
    enabled: true
  }
];

export const DEFAULT_FILE_CATEGORIES: FileCategory[] = [
  { id: 'tests', patterns: ['**/*.test.*', '**/*.spec.*', 'tests/**', '**/__tests__/**'] },
  {
    id: 'dependencies',
    patterns: [
      'pnpm-lock.yaml',
      'package-lock.json',
      'yarn.lock',
      'go.sum',
      'Cargo.lock',
      'poetry.lock',
      'Gemfile.lock'
    ]
  },
  { id: 'generated', patterns: ['*.generated.*', '*.pb.go', '*.min.js', '*.gen.ts'] },
  { id: 'binaries', patterns: ['*.png', '*.jpg', '*.gif', '*.pdf', '*.woff2'] }
];
