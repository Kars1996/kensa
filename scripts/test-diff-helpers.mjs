// Tests for media.ts and stat-view.ts. Run from the repo root.
const root = process.cwd().replace(/\\/g, '/');
const media = await import(`file:///${root}/src/components/diff/media.ts`);
const stat = await import(`file:///${root}/src/lib/stat-view.ts`);
let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console.log(
    ok ? 'PASS' : 'FAIL',
    name,
    ok ? '' : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`
  );
};
eq(
  'name after',
  media.mediaFileName('assets/logo.png', 'new', 'abc1234'),
  'logo.after-abc1234.png'
);
eq(
  'name before',
  media.mediaFileName('a/b/clip.demo.webm', 'old', 'def5678'),
  'clip.demo.before-def5678.webm'
);
eq('name no extension', media.mediaFileName('bin/tool', 'new', ''), 'tool.after');
eq('dotfile keeps its name', media.mediaFileName('.env', 'old', 'x1'), '.env.before-x1');
eq('sides new', media.sidesOf({ type: 'new' }), ['new']);
eq('sides deleted', media.sidesOf({ type: 'deleted' }), ['old']);
eq('sides change', media.sidesOf({ type: 'change' }), ['old', 'new']);
eq('image path', media.isImagePath('x/Logo.PNG'), true);
eq('video path', media.isVideoPath('x/clip.MOV'), true);
eq(
  'downloadable: binary with no hunks',
  media.isDownloadable({ name: 'blob.dat', hunks: [] }),
  true
);
eq(
  'downloadable: moved file is not',
  media.isDownloadable({ name: 'a.ts', hunks: [], prevName: 'b.ts' }),
  false
);
eq('downloadable: text file is not', media.isDownloadable({ name: 'a.ts', hunks: [{}] }), false);
eq('downloadable: pdf with hunks', media.isDownloadable({ name: 'a.pdf', hunks: [{}] }), true);
const all = ['implementation', 'total', 'tests'];
eq('order: only implementation', stat.statViewOrder({ tests: false, other: false }), [
  'implementation'
]);
eq('order: other only', stat.statViewOrder({ tests: false, other: true }), [
  'implementation',
  'total'
]);
eq('order: tests', stat.statViewOrder({ tests: true, other: true }), all);
eq(
  'cycle',
  [
    stat.nextStatView('implementation', all),
    stat.nextStatView('total', all),
    stat.nextStatView('tests', all)
  ],
  ['total', 'tests', 'implementation']
);
eq(
  'cycle: a view that vanished starts over',
  stat.nextStatView('tests', ['implementation', 'total']),
  'implementation'
);
eq(
  'in view: implementation',
  [
    stat.isInStatView('implementation', 'changes'),
    stat.isInStatView('implementation', 'tests'),
    stat.isInStatView('implementation', 'generated')
  ],
  [true, false, false]
);
eq('in view: total', stat.isInStatView('total', 'binaries'), true);
eq(
  'in view: tests',
  [stat.isInStatView('tests', 'tests'), stat.isInStatView('tests', 'changes')],
  [true, false]
);
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
