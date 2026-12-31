import { test } from 'node:test';
import assert from 'node:assert/strict';
import gate from './gate.cjs';
const item = (type) =>
  '- dependency-name: react\n  dependency-version: 1.2.3\n  dependency-type: direct:development\n  update-type: version-update:semver-' +
  type +
  '\n  dependency-group: web';
const msg = (...types) =>
  'Bump packages\n\n---\nupdated-dependencies:\n' +
  types.map(item).join('\n') +
  '\n...\n\nSigned-off-by: dependabot[bot]';
test('every update must be classified, including in groups', () => {
  assert.ok(gate.compatible(msg('minor', 'patch')));
  for (const message of [
    msg('major'),
    msg('minor', 'major'),
    msg('unknown'),
    msg('patch').replace('update-type', 'other'),
    msg('patch').replace('...', ''),
    '',
    msg('patch') + msg('major'),
  ])
    assert.equal(gate.compatible(message), false);
});
test('only the exact signed bot head with passing checks may merge', () => {
  const repo = { full_name: 'org/project', default_branch: 'main' };
  const bot = { login: 'dependabot[bot]' };
  const head = { repo, ref: 'dependabot/npm/package', sha: 'xyz' };
  const run = {
    event: 'pull_request',
    conclusion: 'success',
    head_repository: repo,
    head_sha: head.sha,
    head_branch: head.ref,
  };
  const pr = {
    user: bot,
    state: 'open',
    draft: false,
    head,
    base: { repo, ref: 'main' },
    commits: 1,
    mergeable_state: 'clean',
  };
  const commits = [
    {
      author: bot,
      sha: head.sha,
      commit: { message: msg('patch'), verification: { verified: true } },
    },
  ];
  const checks = {
    total_count: 1,
    check_runs: [{ status: 'completed', conclusion: 'success' }],
  };
  const args = [
    { repository: repo, workflow_run: run },
    pr,
    commits,
    checks,
    { total_count: 0 },
  ];
  assert.ok(gate.eligible(...args));
  for (const change of [
    (a) => (a[0].workflow_run.event = 'push'),
    (a) => (a[0].workflow_run.conclusion = 'failure'),
    (a) => (a[1].draft = true),
    (a) => (a[1].user = { login: 'owner' }),
    (a) => (a[1].head.sha = 'new'),
    (a) => (a[1].head.repo = { full_name: 'fork' }),
    (a) => (a[1].commits = 2),
    (a) => (a[1].base.ref = 'other'),
    (a) => (a[1].mergeable_state = 'unstable'),
    (a) => (a[2][0].commit.verification.verified = false),
    (a) => (a[2][0].commit.message = msg('major')),
    (a) => (a[3].check_runs[0].conclusion = 'failure'),
    (a) => (a[3].total_count = 101),
    (a) => (a[4] = { total_count: 1, state: 'pending' }),
  ]) {
    const modified = structuredClone(args);
    change(modified);
    assert.equal(gate.eligible(...modified), false);
  }
});
