import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
test('generates independent services and refuses overwrite or traversal', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'starter-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (slug, title) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./create.mjs', import.meta.url)), slug, title],
      { cwd },
    ).status;
  assert.notEqual(run('../escape', 'Escape'), 0);
  assert.notEqual(run('unsafe', '<script>'), 0);
  for (const slug of ['seed', 'garden-log']) {
    assert.equal(run(slug, 'Garden Log'), 0);
    assert.notEqual(run(slug, 'Overwrite'), 0);
    assert.match(
      readFileSync(join(cwd, slug, 'web/index.html'), 'utf8'),
      /<title>Garden Log<\/title>/,
    );
    const bot = readFileSync(join(cwd, slug, '.github/dependabot.yml'), 'utf8');
    assert.match(bot, /npm-development-security/);
    assert.match(bot, />=7.0.0/);
    const gate = readFileSync(
      join(cwd, slug, '.github/workflows/compatible-dependencies.yml'),
      'utf8',
    );
    assert.match(gate, /dependabot-merge.yml@[a-f0-9]{40,64}/);
    assert.ok(
      readFileSync(join(cwd, slug, 'go.mod'), 'utf8').startsWith(
        'module github.com/tendstead/' + slug + '\n',
      ),
    );
  }
});
