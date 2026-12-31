import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [name, title, ...extra] = process.argv.slice(2);
if (
  !name ||
  !title ||
  extra.length ||
  !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) ||
  !/^[\p{L}][\p{L}\p{N} -]{0,49}$/u.test(title) ||
  name.length > 50
) {
  throw Error('Expected a lowercase slug and a plain product title');
}
function generate(source, target) {
  mkdirSync(target);
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const input = join(source, entry.name);
    const output = join(target, entry.name);
    if (entry.isDirectory()) generate(input, output);
    else if (entry.isFile())
      writeFileSync(
        output,
        readFileSync(input, 'utf8')
          .replaceAll('__SLUG__', name)
          .replaceAll('__TITLE__', title),
        { flag: 'wx' },
      );
    else throw Error('Unsupported template entry');
  }
}
generate(fileURLToPath(new URL('./app', import.meta.url)), name);
