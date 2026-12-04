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

`ci-on-demand`'s `ci-setup.mjs apply` writes this file from its
`templates/workflows/pr-title.yml` for the budgets that check titles on
GitHub. The `private:free` and `private:minimal` budgets check them locally
(`ci-kind.mjs title`) and have no such workflow.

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

## Protect `main`

Rulesets work on public repos on any plan. A private repo needs a paid plan
(GitHub Pro for a user, Team for an organization).

1. Create the ruleset from
   [../templates/main-ruleset.json](../templates/main-ruleset.json). It blocks
   deleting and force-pushing `main`, requires a PR, and requires the
   `ci-result` check (`ci-on-demand`). The admin role can bypass it.

   ```bash
   gh api -X POST repos/<owner>/<repo>/rulesets \
     --input .agents/skills/earcanjos-release-versioning/templates/main-ruleset.json \
     --jq '.id, .name'
   ```

   Check: `gh api repos/<owner>/<repo>/rulesets` lists `main` as `active`.
   A repo without `ci-on-demand` drops the `required_status_checks` rule, or
   names its own check there.
2. Do not put the GitHub Actions app (`Integration` 15368) on the bypass
   list. GitHub refuses it with HTTP 422, "Actor GitHub Actions integration
   must be part of the ruleset source or owner organization" (skills and
   form-engine, 2026-12-03). The request did not fail on login: nothing is
   created, so fix the JSON and run it again.
3. The `bump` job pushes to `main` (`git push origin HEAD:main`), and the
   ruleset now blocks `GITHUB_TOKEN`. Give the workflow a `RELEASE_TOKEN`
   that acts as an admin:
   - github.com, Settings, Developer settings, Fine-grained tokens, Generate
     new token. Resource owner: the repo's owner (an organization must allow
     fine-grained tokens). Repositories: only the ones that release.
     Permissions: Contents and Pull requests, read and write. Note the expiry
     date.
   - `gh secret set RELEASE_TOKEN -R <owner>/<repo>` for each repo; it asks
     for the token.

   Release PRs are then opened by the token's owner, so the PR workflows run
   on them (they did not with `GITHUB_TOKEN`). Without a token, `auto`
   releases still work; only the patch, minor and major choices fail.
4. Test it without touching `main`:
   `gh workflow run release-please.yml -R <owner>/<repo> -f bump=auto`, then
   `gh run watch -R <owner>/<repo>`. Green means the token is valid. The
   bypass itself is exercised by the first real patch, minor or major bump.
5. When the token expires, every Release Please run fails with "Bad
   credentials". Make a new one and run `gh secret set` again.
