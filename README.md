# Tendstead build tools

Shared build, CI, and release tooling for Tendstead projects.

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

## Checks and provenance

Run the release tests with Node.js 24:

```sh
node --test actions/ghcr-release/release.test.mjs
```

The publisher and its tests come from [Vision Bill PR #22](https://github.com/tendstead/vision-bill/pull/22).
The repository uses [Elastic License 2.0](LICENSE), copied from Vision Bill.
