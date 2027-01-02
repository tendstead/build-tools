# Tendstead build tools

With Node 24 and npm, run `make deps` to cache Prettier and `make fmt` to
format the action sources. Both `make check-local` and `make check` run the
same dependency-free Node tests used by CI.

Shared build, CI, and release tooling for Tendstead projects.

## Initialize a project

Run `node path/to/build-tools/scripts/create.mjs path/to/source garden-log "Garden Log"`
from the parent directory for a new project. Use a trusted reference checkout.
Its committed starter.json names a source slug, title and files array. The
initializer reads only listed UTF-8 files at HEAD, replaces the two names,
and refuses to overwrite an existing directory. It does not initialize Git,
copy credentials from the environment, publish a repository or run project code.
Review generated workflows, metadata and product artwork before publication.

## Release a Go module

For a root module named `github.com/OWNER/REPO` matching its repository, use
`tendstead/build-tools/actions/go-release@<full-commit-sha>` in the publish
job shown below. Grant only `contents: write`. Verify the module path and
run the module checks in the read-only job at the same dispatch commit.

The action shares version allocation, annotated tags, generated notes and
retry handling with container releases. It skips Docker and GHCR. A first
`minor` dispatch creates `v0.1.0`. Rerun the same workflow run after a
partial failure. The tag is visible to Go consumers as soon as it is reserved.
The action rejects versions from v2 onward because those need a versioned
module path.

## Release a container image

The GHCR Action reserves a semantic version, builds and pushes a Linux AMD64
image, verifies the registry digest and source annotations, and creates a GitHub
release in the calling repository. If a release fails, rerun the original
workflow to reuse its reserved version. A fresh dispatch allocates a new version.

Keep the manual trigger and verification job in the app repository. Define a
`workflow_dispatch` choice input named `bump` with `patch`, `minor`, and `major`
as options. Use the same dispatch commit for verification and publication. Add
the following job alongside the app's read-only `verify` job:

```yaml
publish:
  needs: verify
  if: github.event_name == 'workflow_dispatch' && github.ref == format('refs/heads/{0}', github.event.repository.default_branch)
  runs-on: ubuntu-latest
  timeout-minutes: 30
  permissions:
    contents: write
    packages: write
  steps:
    - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      with:
        ref: ${{ github.sha }}
        persist-credentials: false
    - uses: tendstead/build-tools/actions/ghcr-release@<full-commit-sha>
```

Replace `<full-commit-sha>` with the reviewed `build-tools` commit. The Action
uses the caller's `GITHUB_TOKEN` and builds from the root of its checkout. For
serialized releases, use a workflow-level concurrency group such as
`release-${{ github.repository }}` with `cancel-in-progress: false`.

## Merge Dependabot updates after CI

Add this workflow to the app repository's default branch. Set `workflows` to
the name of its pull request CI workflow and replace `<full-commit-sha>` with
the reviewed Build Tools commit.

```yaml
name: Merge Dependabot updates
on:
  workflow_run:
    workflows: [Checks]
    types: [completed]

permissions: {}

jobs:
  merge:
    permissions:
      contents: write
      pull-requests: read
    uses: tendstead/build-tools/.github/workflows/dependabot-merge.yml@<full-commit-sha>
    with:
      merge-method: merge
```

The shared workflow verifies that CI passed for the current head of an open,
non-draft Dependabot PR from the same repository into its default branch.
GitHub applies the app repository's branch rules when processing the merge.
Use `merge` to retain the original commit signatures, or set `squash` or
`rebase` if that matches the app repository's merge policy.

## Checks and provenance

Run the release tests with Node.js 24:

```sh
node --test actions/ghcr-release/release.test.mjs
```

The publisher and its tests come from [Vision Bill PR #22](https://github.com/tendstead/vision-bill/pull/22).
The repository uses [Elastic License 2.0](LICENSE), copied from Vision Bill.

## Maintain Dependabot

Run `node dependabot/audit.mjs` locally with a maintainer's GitHub CLI account.
It reports settings and policy drift on default branches, including outstanding
review branches. It never writes to GitHub. No schedule or organization token
is required in Actions.

Run `node dependabot/policy.mjs write ../example example Checks REVISION` from
this checkout. Supply the target repository directory, repository name, exact
pull request CI workflow name and full reviewed build-tools commit ID. Stage
new manifests before generation. Use check instead of write to detect drift.
Only build-tools itself uses local as the revision. For new repositories enable
the dependency graph, alerts, security updates, secret scanning and push
protection where supported. Verify the default branch and permitted merge method.

Weekly minor and patch updates are grouped by ecosystem, with separate npm
development and production groups. Security updates use separate groups.
TypeScript 7 and later are held. Lookout keeps its joint browser image group.
When security updates omit update-type, the guard requires exactly one
matching stable same-major increase per package in the verified commit.
For Docker and Compose branches the fallback also recognizes stable image
tags such as `alpine-2.9.8` or `v1.65.2-noble` when the variant stays the
same and the summary matches the target version. Major changes and ambiguous
metadata require manual review. The job logs the first reason it stopped,
including the dependency number for grouped classifications. Drift checks
ignore line endings and trailing whitespace but preserve indentation.

The merge workflow runs from the default branch after successful pull request
CI. It accepts a single verified Dependabot commit from the same repository,
requires every dependency to be classified as minor or patch, checks the
current head, mergeability, check runs and commit statuses, and sends the
checked SHA with the merge. It never executes pull request code. A failed
or inconclusive check leaves the PR open. Review the shared changes before
adopting the caller workflows.

The reusable workflow checks out only trusted build-tools code at its own
commit (`job.workflow_sha`) and runs `dependabot/gate.cjs` directly. If the
commit is unavailable, the job fails before checkout. Edit the workflow or
gate directly and run `make check`. The policy generator only writes the
Dependabot configuration and caller workflow.

For an individual new project run `node dependabot/enroll.mjs example`
from a trusted checkout with the maintainer CLI. This enables and verifies
repository security settings. It skips paid private secret scanning. Never
run it with credentials in a pull request. Pass the approved shared revision
to audit.mjs to flag old merge workflow pins as well.

### Recheck a Dependabot PR after a workflow fix

After the caller pin lands on the default branch, run
`node dependabot/reconcile.mjs REPO PR RUN_ID` with the repository name
and the successful pull request CI run ID. This checks the current bot head,
signature, version metadata and checks without writing to GitHub. Append
`--rerun` to replay that CI run. A successful replay can trigger an automatic
merge through the normal workflow. Recheck overlapping lockfile updates one
at a time after the preceding PR settles.
