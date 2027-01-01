// Run locally using an authenticated maintainer CLI. Read-only and unscheduled.
import { execFileSync } from 'node:child_process';
import { matchesPolicy, policy } from './policy.mjs';
function gh(...args) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
const pin = process.argv[2];
if (pin && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(pin))
  throw Error('Expected reviewed build-tools revision');
const repos = JSON.parse(
  gh(
    'repo',
    'list',
    'tendstead',
    '--limit',
    '1000',
    '--json',
    'name,isArchived,isPrivate,defaultBranchRef',
  ),
);
for (const { name, isArchived, isPrivate, defaultBranchRef } of repos) {
  if (isArchived) continue;
  const base = 'repos/tendstead/' + name;
  const api = (path) => JSON.parse(gh('api', base + path));
  const issues = [];
  try {
    if (!isPrivate) {
      const security = api('').security_and_analysis;
      for (const key of ['secret_scanning', 'secret_scanning_push_protection'])
        if (security?.[key]?.status !== 'enabled') issues.push(key);
    }
    try {
      gh('api', base + '/vulnerability-alerts', '--silent');
    } catch {
      issues.push('alerts unavailable');
    }
    const fixes = api('/automated-security-fixes');
    if (!fixes.enabled || fixes.paused) issues.push('security updates');
    if (!['.github', 'roadmap'].includes(name.toLowerCase())) {
      const tree = api('/git/trees/' + defaultBranchRef.name + '?recursive=1');
      if (tree.truncated) throw Error('incomplete tree');
      const files = tree.tree
        .filter((e) => e.type === 'blob')
        .map((e) => e.path);
      const read = (path) =>
        files.includes(path)
          ? Buffer.from(api('/contents/' + path).content, 'base64').toString()
          : '';
      if (
        !matchesPolicy(
          read('.github/dependabot.yml'),
          policy(files, { lookout: name === 'lookout', ui: name === 'ui' }),
        )
      )
        issues.push('dependency policy');
      const merge = read('.github/workflows/compatible-dependencies.yml');
      if (!merge.includes('dependabot-merge.yml')) issues.push('merge gate');
      else if (
        pin &&
        name !== 'build-tools' &&
        !merge.includes('dependabot-merge.yml@' + pin)
      )
        issues.push('outdated merge gate');
      if (!['build-tools', 'backend', 'ui'].includes(name)) {
        if (
          !read('.github/workflows/release.yml').includes(
            'build-tools/actions/ghcr-release@',
          )
        )
          issues.push('shared release');
        if (
          !read('go.mod').includes('github.com/tendstead/backend') &&
          !read('package.json').includes('@prometheus-io/client')
        )
          issues.push('monitoring');
      }
    }
  } catch {
    issues.push('incomplete audit (check access and default branch)');
  }
  console.log(name, issues.join(', ') || 'OK');
  if (issues.length) process.exitCode = 1;
}
