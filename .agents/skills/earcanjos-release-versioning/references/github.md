# GitHub: Release Please and a title check

## `.github/workflows/release-please.yml`

Copy [../templates/release-please.yml](../templates/release-please.yml): Release
Please on every push to `main`, a manual run with a `bump` choice (patch, minor,
major), optional checks after a release (`ci-on-demand`), and a commented deploy
and smoke check. It uses manifest mode, below. The shortest form, for a repo
that only tags:

```yaml
on:
  push:
    branches: [main]
permissions:
  contents: write
  pull-requests: write
jobs:
  release-please:
    runs-on: ubuntu-latest
    steps:
      - uses: googleapis/release-please-action@v5
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json
```

## Manifest mode (several packages, or any extra settings)

The workflow takes `config-file` and `manifest-file` instead of `release-type`:

```yaml
      - uses: googleapis/release-please-action@v5
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json
```

`release-please-config.json`:

```json
{
  "$schema": "https://raw.githubusercontent.com/googleapis/release-please/main/schemas/config.json",
  "bump-minor-pre-major": true,
  "packages": {
    ".": { "release-type": "python", "package-name": "my-tool" },
    "web": { "release-type": "node", "component": "web" }
  }
}
```

`.release-please-manifest.json` holds the current version per path, for
example `{ ".": "0.4.0", "web": "1.2.0" }`. Set it once to the versions in use
today, and the tool keeps it up to date from then on. With more than one
package, tags look like `<component>-v1.2.0`.

## `.github/workflows/pr-title.yml` (squash-merge repos)

```yaml
name: PR title
on:
  pull_request:
    types: [opened, edited, synchronize, reopened]
permissions:
  pull-requests: read
jobs:
  semantic-pr-title:
    runs-on: ubuntu-latest
    steps:
      - uses: amannn/action-semantic-pull-request@v6
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          types: |
            feat
            fix
            perf
            docs
            style
            refactor
            test
            build
            ci
            chore
            revert
          requireScope: false
```

In a merge-commit repo, check each commit instead, for example with
`npx commitlint --from ${{ github.event.pull_request.base.sha }} --to ${{ github.event.pull_request.head.sha }}`
and `@commitlint/config-conventional`. Outside Node, use `cz check --rev-range`.

## Repo settings

- Settings, Actions, General: "Allow GitHub Actions to create and approve pull
  requests" on. The same through the REST API:
  `PUT /repos/{owner}/{repo}/actions/permissions/workflow` with
  `default_workflow_permissions=write`, `can_approve_pull_request_reviews=true`.
- Squash-merge repos: under Settings, General, Pull Requests, allow squash only,
  with the default message set to "Pull request title".
