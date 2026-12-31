// Runs from the trusted reusable workflow. Never check out a pull request.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');

// Security fixes can omit update-type. Match the precise bot-generated line
// for this package and target version, never an editable PR title or body.
function measuredUpgrade(summary, name, version) {
  const clean = (s) => s?.replace(/^"([^"]+)"$/, '$1');
  const matches = [];
  for (const line of summary.split('\n')) {
    const m =
      line.match(
        /^Bumps \[([^\]]+)\]\(https:\/\/[^\s)]+\) from (\S+) to (\S+)\.$/,
      ) || line.match(/^Updates `([^`]+)` from (\S+) to (\S+)$/);
    if (m && m[1] === clean(name)) matches.push(m);
  }
  if (matches.length !== 1) return false;
  const [, , before, after] = matches[0];
  const semver = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  if (after !== clean(version) || !semver.test(before) || !semver.test(after))
    return false;
  const [, a, b, c] = before.match(semver);
  const [, x, y, z] = after.match(semver);
  return (
    a === x && (BigInt(y) > BigInt(b) || (y === b && BigInt(z) > BigInt(c)))
  );
}

function compatible(message) {
  const sections = message.split('\n---\nupdated-dependencies:\n');
  if (sections.length !== 2) return false;
  const [list, end, ...extra] = sections[1].split('\n...\n');
  if (
    end === undefined ||
    extra.length ||
    !list.startsWith('- dependency-name: ')
  )
    return false;
  return list
    .slice(2)
    .split('\n- ')
    .every((entry) => {
      const lines = entry.split('\n');
      const name = lines.shift().match(/^dependency-name: (.+)$/)?.[1];
      if (!name) return false;
      const versions = lines.filter((line) =>
        line.startsWith('  dependency-version: '),
      );
      const updates = lines.filter((line) => line.startsWith('  update-type:'));
      return (
        (updates.length === 1
          ? /^  update-type: version-update:semver-(minor|patch)$/.test(
              updates[0],
            )
          : updates.length === 0 &&
            versions.length === 1 &&
            measuredUpgrade(
              sections[0],
              name,
              versions[0].slice('  dependency-version: '.length),
            )) &&
        lines.every((line) =>
          /^  (dependency-version|dependency-type|dependency-group|update-type): .+$/.test(
            line,
          ),
        )
      );
    });
}

function eligible(event, pr, commits, checks, statuses) {
  const run = event.workflow_run;
  const repo = event.repository.full_name;
  const bot = 'dependabot[bot]';
  return (
    run.event === 'pull_request' &&
    run.conclusion === 'success' &&
    run.head_repository?.full_name === repo &&
    run.head_branch.startsWith('dependabot/') &&
    pr.user.login === bot &&
    pr.state === 'open' &&
    pr.draft === false &&
    pr.base.ref === event.repository.default_branch &&
    pr.base.repo.full_name === repo &&
    pr.head.repo?.full_name === repo &&
    pr.head.ref === run.head_branch &&
    pr.head.sha === run.head_sha &&
    pr.mergeable_state === 'clean' &&
    pr.commits === 1 &&
    commits.length === 1 &&
    commits[0].sha === run.head_sha &&
    commits[0].author?.login === bot &&
    commits[0].commit.verification?.verified === true &&
    compatible(commits[0].commit.message) &&
    checks.total_count === checks.check_runs.length &&
    checks.total_count > 0 &&
    checks.check_runs.some((c) => c.conclusion === 'success') &&
    checks.check_runs.every(
      (c) =>
        c.status === 'completed' &&
        ['success', 'skipped'].includes(c.conclusion),
    ) &&
    (statuses.total_count === 0 || statuses.state === 'success')
  );
}

function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const run = event.workflow_run;
  const repo = event.repository.full_name;
  const api = (path, ...args) =>
    JSON.parse(
      execFileSync('gh', ['api', 'repos/' + repo + '/' + path, ...args], {
        encoding: 'utf8',
      }),
    );
  const prs = api(
    'pulls?state=open&head=' +
      encodeURIComponent(event.repository.owner.login + ':' + run.head_branch),
  );
  if (prs.length !== 1) return;
  const path = 'pulls/' + prs[0].number;
  const pr = api(path);
  const head = 'commits/' + run.head_sha;
  if (
    !eligible(
      event,
      pr,
      api(path + '/commits'),
      api(head + '/check-runs?per_page=100'),
      api(head + '/status'),
    )
  ) {
    console.log('Manual review required or checks incomplete.');
    return;
  }
  const result = api(
    path + '/merge',
    '--method',
    'PUT',
    '-f',
    'merge_method=' + process.env.MERGE_METHOD,
    '-f',
    'sha=' + run.head_sha,
  );
  if (!result.merged) throw Error('Merge declined');
}
if (require.main === module) main();
module.exports = { compatible, eligible };
