// Maintainer CLI. Never merges directly. Only replay explicitly selected CI.
import { execFileSync } from 'node:child_process';
import gate from './gate.cjs';

const [name, number, id, flag, ...extra] = process.argv.slice(2);
if (
  !/^[a-z0-9-]+$/.test(name ?? '') ||
  !/^\d+$/.test(number) ||
  !/^\d+$/.test(id) ||
  (flag && flag !== '--rerun') ||
  extra.length
)
  throw Error('Usage: node dependabot/reconcile.mjs REPO PR RUN_ID [--rerun]');
const repo = 'tendstead/' + name;
const read = (path = '') =>
  JSON.parse(
    execFileSync('gh', ['api', 'repos/' + repo + path], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    }),
  );
const repository = read();
const workflow_run = read('/actions/runs/' + id);
const path = '/pulls/' + number;
const pr = read(path);
const head = '/commits/' + workflow_run.head_sha;
const caller = read('/contents/.github/workflows/compatible-dependencies.yml');
const yaml = Buffer.from(caller.content, 'base64').toString();
if (
  !yaml.includes(
    '    workflows: [' + JSON.stringify(workflow_run.name) + ']',
  ) ||
  workflow_run.repository.full_name !== repo
)
  throw Error('Run does not match the configured CI trigger');
const reason = gate.rejectionReason(
  { repository, workflow_run },
  pr,
  read(path + '/commits'),
  read(head + '/check-runs?per_page=100'),
  read(head + '/status'),
);
if (reason) throw Error(reason);
console.log(repo + '#' + number, pr.head.sha, 'eligible');
if (flag === '--rerun')
  execFileSync('gh', ['run', 'rerun', id, '--repo', repo], {
    stdio: 'inherit',
  });
