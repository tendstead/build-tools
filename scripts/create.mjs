import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Only copy explicitly listed regular files from one committed revision.
// Ignore untracked files, credentials, worktree edits and symbolic links.
export function generate(root, slug, title, source) {
  if (
    !slug ||
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug) ||
    slug.length > 50 ||
    !title ||
    !/^[\p{L}][\p{L}\p{N} -]{0,49}$/u.test(title)
  )
    throw Error('Expected a lowercase slug and a plain product title');
  const spec = JSON.parse(source('starter.json'));
  if (
    !spec.slug ||
    !spec.title ||
    spec.title === spec.slug ||
    !Array.isArray(spec.files) ||
    !spec.files.length
  )
    throw Error('Invalid starter manifest');
  const files = new Map();
  for (const path of spec.files) {
    if (
      typeof path !== 'string' ||
      files.has(path) ||
      path
        .split('/')
        .some(
          (part) =>
            !/^[-.\w]+$/.test(part) || /^(\.{1,2}|\.git|\.env.*)$/i.test(part),
        )
    )
      throw Error('Unsafe or duplicate path');
    const data = source(path);
    if (data.includes(0)) throw Error('Expected UTF-8 sources');
    files.set(
      path,
      data
        .toString('utf8')
        .replaceAll(spec.slug, () => slug)
        .replaceAll(spec.title, () => title),
    );
  }
  const output = join(root, slug);
  mkdirSync(output);
  for (const [path, data] of files) {
    const target = join(output, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data, { flag: 'wx' });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cwd, slug, title, ...extra] = process.argv.slice(2);
  if (!cwd || !title || extra.length)
    throw Error('Usage: node scripts/create.mjs SOURCE SLUG TITLE');
  const git = (...args) =>
    execFileSync('git', ['--literal-pathspecs', ...args], {
      cwd,
      maxBuffer: 8 * 1024 * 1024,
    });
  const head = git('rev-parse', '--verify', 'HEAD').toString().trim();
  generate(process.cwd(), slug, title, (path) => {
    const row = git('ls-tree', head, '--', path).toString();
    if (!row.startsWith('100644 blob '))
      throw Error('Expected a tracked regular file: ' + path);
    return git('show', head + ':' + path);
  });
  console.log('Created ' + slug + ' from ' + head);
}
