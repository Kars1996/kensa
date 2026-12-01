// Unit test for repairPatch and hydrationFits. Run from the repo root with: node <this file>
const root = process.cwd().replace(/\\/g, '/');
const lib = await import(`file:///${root}/node_modules/@pierre/diffs/dist/index.js`);
const { repairPatch, hydrationFits } = await import(
  `file:///${root}/src/components/diff/patch-repair.ts`
);
const { processPatch, hydratePartialDiff, DiffHunksRenderer } = lib;
console.error = () => {};

let failed = 0;
const check = (name, ok) => {
  if (!ok) failed += 1;
  console.log(ok ? 'PASS' : 'FAIL', name);
};

async function throws(file, style) {
  try {
    await new DiffHunksRenderer({ theme: 'pierre-dark', diffStyle: style }).asyncRender(file);
    return false;
  } catch {
    return true;
  }
}

// 1. A good patch comes back unchanged.
const good =
  'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+c\n\\ No newline at end of file\n';
check('good patch unchanged', repairPatch(good) === good);
check('empty patch unchanged', repairPatch('') === '');

// 2. The marker in the middle of a hunk throws before the repair and not after.
const H = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n';
const bad = H + '@@ -1,2 +1,1 @@\n a\n\\ No newline at end of file\n-b\n';
let broke = false;
for (const f of processPatch(bad).files)
  broke ||= (await throws(f, 'unified')) || (await throws(f, 'split'));
check('mid-hunk marker throws without repair', broke);
let fixed = true;
for (const f of processPatch(repairPatch(bad)).files)
  fixed &&= !(await throws(f, 'unified')) && !(await throws(f, 'split'));
check('mid-hunk marker draws after repair', fixed);

// 3. A stripped context line becomes context again, and the counts then fit.
const stripped = H + '@@ -1,4 +1,4 @@\n a\n\n-b\n+c\n d\n';
const fixedStripped = repairPatch(stripped);
check('stripped context line gets its space', fixedStripped.includes('\n a\n \n-b'));
const parsed = processPatch(fixedStripped).files[0];
check(
  'stripped context: counts parse as 4/4',
  parsed.hunks[0].additionCount === 4 && parsed.hunks[0].deletionCount === 4
);
check(
  'trailing blank line is not touched',
  repairPatch(H + '@@ -1,1 +1,1 @@\n-a\n+b\n').endsWith('+b\n')
);
check(
  'CRLF stripped line',
  repairPatch(H + '@@ -1,4 +1,4 @@\r\n a\r\n\r\n-b\r\n+c\r\n d\r\n').includes('\n \r\n')
);

// 4. Fuzz: after the repair the plain path never throws.
let seed = 11;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)];
function base() {
  const out = ['diff --git a/x.json b/x.json', 'index 1..2 100644', '--- a/x.json', '+++ b/x.json'];
  const hunks = 1 + Math.floor(rnd() * 3);
  let o = 1,
    n = 1;
  for (let h = 0; h < hunks; h += 1) {
    const body = [];
    let oc = 0,
      nc = 0;
    const len = 1 + Math.floor(rnd() * 8);
    for (let i = 0; i < len; i += 1) {
      const t = pick([' ', ' ', '-', '+']);
      body.push(t + 'line ' + i);
      if (t !== '+') oc += 1;
      if (t !== '-') nc += 1;
    }
    if (rnd() < 0.2) body.push('\\ No newline at end of file');
    out.push(`@@ -${o},${oc} +${n},${nc} @@`, ...body);
    o += oc + 5;
    n += nc + 5;
  }
  return out;
}
function corrupt(lines) {
  const l = [...lines];
  const k = Math.floor(rnd() * 4);
  for (let i = 0; i < k; i += 1) {
    const idx = 4 + Math.floor(rnd() * (l.length - 4));
    switch (Math.floor(rnd() * 7)) {
      case 0:
        l.splice(idx, 1);
        break;
      case 1:
        l.splice(idx, 0, '');
        break;
      case 2:
        l[idx] = l[idx].replace(/\d+/, (m) => String(Number(m) + pick([-2, -1, 1, 3])));
        break;
      case 3:
        l[idx] = l[idx] + '\r';
        break;
      case 4:
        l.splice(idx, 0, '\\ No newline at end of file');
        break;
      case 5:
        l.splice(idx, 0, 'garbage line');
        break;
      case 6:
        l[idx] = l[idx].slice(1);
        break;
    }
  }
  return l.join(pick(['\n', '\r\n'])) + '\n';
}
let before = 0,
  after = 0,
  total = 0;
const samples = [];
for (let i = 0; i < 6000; i += 1) {
  const patch = corrupt(base());
  total += 1;
  for (const [label, text] of [
    ['raw', patch],
    ['fixed', repairPatch(patch)]
  ]) {
    let bad = false;
    try {
      for (const f of processPatch(text).files)
        for (const style of ['unified', 'split']) bad ||= await throws(f, style);
    } catch {
      bad = true;
    }
    if (bad && label === 'raw') before += 1;
    if (bad && label === 'fixed') {
      after += 1;
      if (samples.length < 3) samples.push(JSON.stringify(text));
    }
  }
}
console.log(`fuzz: ${total} patches, ${before} throw raw, ${after} throw after repair`);
for (const s of samples) console.log('  still throws:', s);
check('fuzz: repair removes every throw', after === 0 && before > 0);

// 5. hydrationFits catches the loaded file shapes that throw in the renderer.
const patch =
  'diff --git a/biome.json b/biome.json\n--- a/biome.json\n+++ b/biome.json\n@@ -1,4 +1,5 @@\n {\n   "a": 1,\n-  "b": 2\n+  "b": 2,\n+  "c": 3\n }\n';
const oldFile = '{\n  "a": 1,\n  "b": 2\n}\n';
const newFile = '{\n  "a": 1,\n  "b": 2,\n  "c": 3\n}\n';
const file = processPatch(patch).files[0];
const pair = (o, n) => ({
  oldFile: { name: 'biome.json', contents: o },
  newFile: { name: 'biome.json', contents: n }
});
async function drawsHydrated(o, n) {
  try {
    const h = hydratePartialDiff('clone', file, pair(o, n));
    return !(await throws(h, 'unified')) && !(await throws(h, 'split'));
  } catch {
    return false;
  }
}
const cases = [
  ['right files', oldFile, newFile],
  ['CRLF files', oldFile.replace(/\n/g, '\r\n'), newFile.replace(/\n/g, '\r\n')],
  ['no final newline', oldFile.trimEnd(), newFile.trimEnd()],
  ['BOM', '﻿' + oldFile, '﻿' + newFile],
  ['old missing', '', newFile],
  ['new missing', oldFile, ''],
  ['new too short', oldFile, '{\n}\n'],
  ['old too short', '{\n}\n', newFile],
  ['old from a moved base', '{\n  "x": 0,\n  "y": 1,\n  "b": 2\n}\n', newFile],
  ['same file twice', oldFile, oldFile]
];
for (const [name, o, n] of cases) {
  const fits = hydrationFits(file, pair(o, n));
  const draws = await drawsHydrated(o, n);
  // The check must never say "fits" for a pair that throws.
  check(`hydrationFits ${name}: fits=${fits}, draws=${draws}`, !fits || draws);
}
check('hydrationFits accepts the right files', hydrationFits(file, pair(oldFile, newFile)));
check(
  'hydrationFits accepts CRLF files',
  hydrationFits(file, pair(oldFile.replace(/\n/g, '\r\n'), newFile.replace(/\n/g, '\r\n')))
);
check('hydrationFits rejects empty old file', !hydrationFits(file, pair('', newFile)));
check(
  'hydrationFits rejects a moved base',
  !hydrationFits(file, pair('{\n  "x": 0,\n  "y": 1,\n  "b": 2\n}\n', newFile))
);
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
