import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  mergeMethod,
  caller,
  discover,
  matchesPolicy,
  policy,
} from './policy.mjs';

test('nested manifests, Compose and Dockerfiles are discovered without scaffolds', () => {
  const files = [
    'go.mod',
    'deploy/login/go.mod',
    'web/package.json',
    'worker/requirements.txt',
    'worker/Dockerfile',
    'Dockerfile.check',
    'compose.tools.yaml',
    'templates/app/package.json',
  ];
  const d = discover(files);
  assert.deepEqual([...d.get('gomod')], ['/', '/deploy/login']);
  assert.deepEqual([...d.get('docker')], ['/worker', '/']);
  assert.deepEqual([...d.get('npm')], ['/web']);
  assert.ok(d.has('pip') && d.has('docker-compose'));
  const output = policy(files);
  assert.match(output, /dependency-type: development/);
  assert.match(output, /dependency-type: production/);
  assert.match(output, /security-updates/);
  assert.match(output, />=7.0.0/);
  assert.match(output, /update-types: \[minor, patch\]/);
});
test('preserve coupled Playwright updates and package release policy', () => {
  const files = ['web/package.json', 'compose.yaml'];
  assert.equal(
    policy(files, { lookout: true }).match(
      /multi-ecosystem-group: web-and-compose/g,
    ).length,
    2,
  );
  assert.match(policy(files, { ui: true }), /release:none/);
  assert.throws(() => caller('Checks', 'main'));
  assert.throws(() => caller('Checks\nbad', 'local'));
  assert.match(caller('CI', 'b'.repeat(40)), /workflows: \["CI"\]/);
});
test('the published workflow runs the tested guard without checking out PR code', () => {
  const text = readFileSync(
    new URL('../.github/workflows/dependabot-merge.yml', import.meta.url),
    'utf8',
  );
  assert.match(
    text,
    /concurrency:\n      group: dependabot-merge\n      queue: max/,
  );
  const beforeCheckout = text.split('uses: actions/checkout@')[0];
  assert.match(beforeCheckout, /WORKFLOW_SHA: \$\{\{ job\.workflow_sha \}\}/);
  const [, guard] = beforeCheckout.match(/run: '([^']+)'/);
  const check = (sha) =>
    spawnSync('bash', ['-c', guard], { env: { WORKFLOW_SHA: sha } }).status;
  assert.equal(check('b'.repeat(40)), 0);
  assert.equal(check('a1'.repeat(32)), 0);
  for (const length of [39, 41, 63, 65])
    assert.equal(check('a'.repeat(length)), 1);
  assert.equal(check('a'.repeat(63) + 'g'), 1);
  assert.equal(check(''), 1);
  assert.equal(check('main'), 1);
  assert.equal(text.match(/uses: actions\/checkout@/g)?.length, 1);
  assert.match(text, /uses: actions\/checkout@[a-f0-9]{40}\b/);
  assert.match(text, /^          repository: tendstead\/build-tools$/m);
  assert.match(text, /^          ref: \$\{\{ job\.workflow_sha \}\}$/m);
  assert.match(text, /^          persist-credentials: false$/m);
  assert.match(text, /^        run: node dependabot\/gate\.cjs$/m);
});

test('drift checks tolerate line endings but preserve indentation and policy values', () => {
  const text = policy(['package.json']);
  assert.ok(matchesPolicy(text.replaceAll('\n', '  \r\n'), text));
  assert.ok(matchesPolicy(text.trimEnd(), text));
  assert.ok(
    !matchesPolicy(text.replace('    directory:', '  directory:'), text),
  );
  assert.ok(!matchesPolicy(text.replace('minor, patch', 'major, patch'), text));
});

test('generated callers respect merge-only main rules and existing preferences', () => {
  for (const repo of ['vision-bill', 'build-tools', 'stories', 'lookout'])
    assert.equal(mergeMethod(repo), 'merge');
  assert.equal(mergeMethod('ui'), 'squash');
});
