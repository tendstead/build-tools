// Runs from the trusted reusable workflow. Never check out a pull request.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');

// Security fixes can omit update-type. Match the precise bot-generated line
// for this package and target version, never an editable PR title or body.
const clean = (s) => s?.replace(/^"([^"]+)"$/, '$1');

function parseVersion(value, docker) {
  // Only recognize known stable variants. A prerelease is never a variant.
  const tag =
    docker &&
    value.match(
      /^(alpine-)?(v?\d+\.\d+\.\d+)(-alpine(?:\d+\.\d+)?|-noble|-bookworm|-trixie|-slim)?$/,
    );
  if (tag && tag[1] && tag[3]) return;
  const version = (tag ? tag[2] : value).match(
    /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/,
  );
  if (!version) return;
  const [major, minor, patch] = version.slice(1).map(BigInt);
  return { major, minor, patch, variant: tag ? tag[1] || tag[3] : undefined };
}

function upgradeReason(summary, name, version, docker) {
  const matches = new Map();
  for (const line of summary.split('\n')) {
    const m =
      line.match(
        /^Bumps \[([^\]]+)\]\(https:\/\/[^\s)]+\) from (\S+) to (\S+)\.$/,
      ) ||
      line.match(/^Updates `([^`]+)` from (\S+) to (\S+)$/) ||
      (docker && line.match(/^Bumps (\S+) from (\S+) to (\S+)\.$/));
    if (m && m[1] === clean(name)) matches.set(docker ? m[0] : matches.size, m);
  }
  if (matches.size !== 1) return 'Missing or ambiguous version summary';
  const [, , before, after] = matches.values().next().value;
  if (after !== clean(version) && !(docker && version === "'" + after + "'"))
    return 'Summary and metadata targets disagree';
  // Floating Docker tags must retain the same precision on both sides.
  const minorTag = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  const pair = docker && minorTag.test(before) && minorTag.test(after);
  const a = parseVersion(pair ? before + '.0' : before, docker);
  const b = parseVersion(pair ? after + '.0' : after, docker);
  if (!a || !b || a.variant !== b.variant)
    return 'Unsupported version or changed image variant';
  if (a.major !== b.major) return 'Major version change';
  if (b.minor < a.minor || (b.minor === a.minor && b.patch <= a.patch))
    return 'Version did not increase';
}

function classificationReason(message, branch = '') {
  const sections = message.split('\n---\nupdated-dependencies:\n');
  if (sections.length !== 2) return 'Missing or ambiguous Dependabot metadata';
  const [list, end, ...extra] = sections[1].split('\n...\n');
  if (
    end === undefined ||
    extra.length ||
    !list.startsWith('- dependency-name: ')
  )
    return 'Malformed dependency list';
  const docker = /^dependabot\/(docker|docker-compose)\//.test(branch);
  for (const [index, entry] of list.slice(2).split('\n- ').entries()) {
    const lines = entry.split('\n');
    const name = lines.shift().match(/^dependency-name: (.+)$/)?.[1];
    const label = 'Dependency ' + (index + 1) + ': ';
    if (!name) return label + 'Missing name';
    const fields = new Map();
    for (const line of lines) {
      const field = line.match(
        /^  (dependency-version|dependency-type|dependency-group|update-type): (.+)$/,
      );
      if (!field || fields.has(field[1]))
        return label + 'Unknown or duplicate metadata';
      fields.set(field[1], field[2]);
    }
    const type = fields.get('update-type');
    if (type) {
      if (type === 'version-update:semver-major')
        return label + 'Major version change';
      if (!/^version-update:semver-(minor|patch)$/.test(type))
        return label + 'Unsupported update type';
    }
    // Docker metadata can lag behind a rebased tag even with an explicit type.
    if (!type || docker) {
      const target = fields.get('dependency-version');
      if (!target) return label + 'Missing target version';
      const reason = upgradeReason(sections[0], name, target, docker);
      if (reason) return label + reason;
    }
  }
}

function rejectionReason(event, pr, commits, checks, statuses) {
  const run = event.workflow_run;
  const repo = event.repository.full_name;
  const bot = 'dependabot[bot]';
  if (run.event !== 'pull_request' || run.conclusion !== 'success')
    return 'PR workflow did not succeed';
  if (
    run.head_repository?.full_name !== repo ||
    pr.base.repo.full_name !== repo ||
    pr.head.repo?.full_name !== repo
  )
    return 'Repository mismatch';
  if (!run.head_branch.startsWith('dependabot/') || pr.user.login !== bot)
    return 'Unexpected PR author or branch';
  if (pr.state !== 'open' || pr.draft !== false)
    return 'PR is closed or a draft';
  if (pr.base.ref !== event.repository.default_branch)
    return 'Unexpected base branch';
  if (pr.head.ref !== run.head_branch || pr.head.sha !== run.head_sha)
    return 'PR head changed since CI';
  if (pr.commits !== 1 || commits.length !== 1)
    return 'Expected exactly one commit';
  const [head] = commits;
  if (
    head.sha !== run.head_sha ||
    head.author?.login !== bot ||
    head.commit.verification?.verified !== true
  )
    return 'Expected a verified Dependabot commit at the tested SHA';
  const reason = classificationReason(head.commit.message, run.head_branch);
  if (reason) return reason;
  if (
    checks.total_count !== checks.check_runs.length ||
    !(checks.total_count > 0)
  )
    return 'Missing or incomplete check results';
  if (checks.check_runs.some((c) => c.status !== 'completed'))
    return 'Checks still running';
  if (
    !checks.check_runs.some((c) => c.conclusion === 'success') ||
    !checks.check_runs.every((c) =>
      ['success', 'skipped'].includes(c.conclusion),
    )
  )
    return 'Checks failed or none succeeded';
  if (statuses.total_count !== 0 && statuses.state !== 'success')
    return 'Commit statuses pending or failed';
  if (pr.mergeable_state !== 'clean') return 'PR mergeability is not clean';
}

async function retry(
  check,
  write,
  wait = require('node:timers/promises').setTimeout,
) {
  for (let attempt = 0; ; attempt++) {
    const reason = check();
    if (reason) {
      if (reason !== 'unknown' || attempt === 3) return reason;
    } else {
      try {
        write();
        return;
      } catch (error) {
        const message = error.stderr?.toString() || '';
        if (
          attempt === 3 ||
          !message.includes('Base branch was modified') ||
          !message.includes('HTTP 405')
        )
          throw error;
      }
    }
    await wait(2000 * 2 ** attempt);
  }
}

async function main() {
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
  if (prs.length !== 1)
    return console.log('Expected one open PR for this branch.');
  const path = 'pulls/' + prs[0].number;
  const reason = await retry(
    () => {
      const pr = api(path);
      const head = 'commits/' + run.head_sha;
      const rejection = rejectionReason(
        event,
        pr,
        api(path + '/commits'),
        api(head + '/check-runs?per_page=100'),
        api(head + '/status'),
      );
      return rejection === 'PR mergeability is not clean' &&
        pr.mergeable_state === 'unknown'
        ? 'unknown'
        : rejection;
    },
    () => {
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
    },
  );
  if (reason) console.log('Manual review required. ' + reason);
}
if (require.main === module) main();
module.exports = {
  retry,
  compatible: (...args) => !classificationReason(...args),
  eligible: (...args) => !rejectionReason(...args),
  rejectionReason,
};
