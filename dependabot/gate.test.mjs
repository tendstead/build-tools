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
    msg('minor').replace(
      '  dependency-type:',
      '  dependency-version: 2.0.0\n  dependency-type:',
    ),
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
  assert.equal(gate.rejectionReason(...args), undefined);
  for (const [change, expected] of [
    [(a) => (a[1].head.sha = 'new'), /head changed/],
    [
      (a) => (a[2][0].commit.message = msg('patch', 'major')),
      /Dependency 2: Major/,
    ],
    [(a) => (a[3].check_runs[0].status = 'queued'), /still running/],
    [(a) => (a[3].check_runs[0].conclusion = 'failure'), /Checks failed/],
    [(a) => (a[4] = { total_count: 1, state: 'pending' }), /statuses pending/],
  ]) {
    const changed = structuredClone(args);
    change(changed);
    assert.match(gate.rejectionReason(...changed), expected);
  }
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
test('security updates require matching package and stable same-major upgrades', () => {
  const message =
    'Bumps [demo](https://example.org/demo) from 2.3.4 to 2.4.0.\n\n---\nupdated-dependencies:\n- dependency-name: demo\n  dependency-version: 2.4.0\n  dependency-type: indirect\n...\n';
  assert.ok(gate.compatible(message));
  for (const before of ['1.3.4', '2.3.4-beta', '2.4.0', '2.5.0', 'unknown'])
    assert.equal(gate.compatible(message.replace('2.3.4', before)), false);
  assert.equal(
    gate.compatible(message.replace('name: demo', 'name: other')),
    false,
  );
  assert.equal(
    gate.compatible(message.replace('version: 2.4.0', 'version: 2.4.1')),
    false,
  );
  const grouped = message
    .replace(
      'Bumps [demo](https://example.org/demo) from 2.3.4 to 2.4.0.',
      'Updates `demo` from 2.3.4 to 2.4.0\nUpdates `other` from 1.0.0 to 1.0.1',
    )
    .replace(
      '\n...',
      '\n- dependency-name: other\n  dependency-version: 1.0.1\n...',
    );
  assert.ok(gate.compatible(grouped));
  assert.equal(
    gate.compatible(grouped.replace('from 1.0.0', 'from 0.1.0')),
    false,
  );
});

test('Docker fallback requires matching, stable image variants and targets', () => {
  const branch = 'dependabot/docker/images';
  const bump = (from, to, target = to) =>
    `Bumps denoland/deno from ${from} to ${to}.\n\n---\nupdated-dependencies:\n- dependency-name: denoland/deno\n  dependency-version: ${target}\n  dependency-type: direct:production\n...\n`;
  for (const [from, to] of [
    ['alpine-2.9.8', 'alpine-2.9.10'],
    ['24.1.0-alpine3.23', '24.2.0-alpine3.23'],
    ['v1.65.2-noble', 'v1.66.1-noble'],
  ]) {
    assert.ok(gate.compatible(bump(from, to), branch));
    assert.ok(!gate.compatible(bump(from, to), 'dependabot/npm_and_yarn/web'));
  }
  const stale = bump('1.26.12', '1.27.5', '1.27.4').replace(
    '  dependency-type:',
    '  update-type: version-update:semver-minor\n  dependency-type:',
  );
  assert.ok(!gate.compatible(stale, branch));
  assert.ok(gate.compatible(stale.replace('1.27.4', '1.27.5'), branch));
  for (const args of [
    ['alpine-2.9.8', 'alpine-2.9.10', 'alpine-2.9.9'],
    ['alpine-2.9.8', 'alpine-3.0.0'],
    ['2.9.8-alpine', '2.9.9-bookworm'],
    ['2.9.8-rc', '2.9.9-rc'],
    ['2.9.8', '2.9.7'],
    ['alpine-2.9.8', '2.9.9'],
  ])
    assert.ok(!gate.compatible(bump(...args), branch));
});

test('repeated Docker summaries must describe the same stable upgrade', () => {
  const branch = 'dependabot/docker/images';
  const line = 'Updates `golang` from 1.26 to 1.27';
  const message = [
    line,
    line,
    '---',
    'updated-dependencies:',
    '- dependency-name: golang',
    "  dependency-version: '1.27'",
    '  update-type: version-update:semver-minor',
    '...',
    '',
  ].join('\n');
  assert.ok(gate.compatible(message, branch));
  for (const bad of [
    message.replace('1.26', '1.25'),
    message.replaceAll('1.27', '2.27'),
    message.replaceAll('1.26', '1.26.1'),
    message.replaceAll('1.27', '1.27-rc'),
    message.replace("'1.27'", "'1.28'"),
  ])
    assert.ok(!gate.compatible(bad, branch));
});

test('retry only transient state, rechecking eligibility before another write', async () => {
  const race = Object.assign(new Error(), {
    stderr: Buffer.from(
      'gh: Base branch was modified. Review and try the merge again. (HTTP 405)',
    ),
  });
  const denied = Object.assign(new Error(), {
    stderr: Buffer.from(
      'gh: Squash merges are not allowed on this repository. (HTTP 405)',
    ),
  });
  let checks = 0,
    writes = 0;
  const wait = async () => {};
  const write = () => {
    if (++writes === 1) throw race;
  };
  await gate.retry(() => (++checks === 1 ? 'unknown' : undefined), write, wait);
  assert.deepEqual([checks, writes], [3, 2]);
  checks = writes = 0;
  assert.equal(
    await gate.retry(
      () => (++checks === 1 ? undefined : 'head changed'),
      write,
      wait,
    ),
    'head changed',
  );
  assert.equal(writes, 1);
  await assert.rejects(
    gate.retry(
      () => undefined,
      () => {
        throw denied;
      },
      wait,
    ),
    denied,
  );
  checks = 0;
  assert.equal(
    await gate.retry(
      () => {
        checks++;
        return 'unknown';
      },
      write,
      wait,
    ),
    'unknown',
  );
  assert.equal(checks, 4);
});
