import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generate } from './create.mjs';
test('only explicit paths are read and existing output stays intact', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'init-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const template = (files) => (path) =>
    Buffer.from(
      path === 'starter.json'
        ? JSON.stringify({ slug: 'sample', title: 'Sample', files })
        : 'sample Sample',
    );
  const run = (slug, title, files = ['nested/file']) =>
    generate(cwd, slug, title, template(files));
  for (const path of [
    '../leak',
    '/root',
    '.git/config',
    '.env',
    '.env.local',
    'dir/../x',
    'dir\\x',
  ])
    assert.throws(() => run('one', 'App', [path]));
  assert.equal(existsSync(join(cwd, 'one')), false);
  assert.throws(() => run('../escape', 'App'));
  assert.throws(() => run('unsafe', '<script>'));
  for (const slug of ['garden', 'food-log']) {
    run(slug, 'Gärten');
    assert.throws(() => run(slug, 'Overwrite'));
    assert.equal(
      readFileSync(join(cwd, slug, 'nested/file'), 'utf8'),
      slug + ' Gärten',
    );
  }
});
