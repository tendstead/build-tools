import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { caller, discover, policy, workflow } from './policy.mjs';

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
  assert.equal(text, workflow());
  assert.doesNotMatch(text, /actions\/checkout/);
});
