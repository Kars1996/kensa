// Prints the release notes for a tag. The notes are the "## Changelog" sections of the pull requests
// merged since the previous tag. The release workflow runs this script, and the website shows the notes.
// Usage: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/name node scripts/release-notes.mjs v1.2.3
import { execFileSync } from 'node:child_process';

const tag = process.argv[2];
const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;

if (!tag || !repo) {
  console.error('Usage: GITHUB_REPOSITORY=owner/name node scripts/release-notes.mjs <tag>');
  process.exit(1);
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function previousTag() {
  try {
    return git('describe', '--tags', '--abbrev=0', '--match', 'v*', '--exclude', tag, 'HEAD');
  } catch {
    return null;
  }
}

async function github(path) {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  });
  if (!response.ok) throw new Error(`GitHub ${path} returned ${response.status}`);
  return response.json();
}

function changelogSection(body) {
  const withoutComments = (body ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const match = withoutComments.match(
    /^##[ \t]+Changelog[ \t]*\r?\n([\s\S]*?)(?=^##[ \t]|(?![\s\S]))/im
  );
  return match ? match[1].trim() : '';
}

async function mergedPullRequests(range) {
  const shas = git('log', '--reverse', '--format=%H', ...range)
    .split('\n')
    .filter(Boolean);
  const seen = new Map();
  for (const sha of shas) {
    const pulls = await github(`/commits/${sha}/pulls`);
    for (const pull of pulls) {
      if (pull.merged_at && !seen.has(pull.number)) seen.set(pull.number, pull);
    }
  }
  return [...seen.values()];
}

const previous = previousTag();
const range = previous ? [`${previous}..HEAD`] : ['HEAD'];
const sections = (await mergedPullRequests(range))
  .map((pull) => changelogSection(pull.body))
  .filter(Boolean);

const notes = sections.length > 0 ? sections.join('\n\n') : 'Fixes and small improvements.';
const compare = previous
  ? `https://github.com/${repo}/compare/${previous}...${tag}`
  : `https://github.com/${repo}/commits/${tag}`;

console.log(`${notes}\n\n[Every commit in ${tag}](${compare})`);
