# GitLab and Bitbucket

The convention is the same everywhere: conventional commits, a deferred bump
and a human gate where the platform allows one. Only the automation differs.

## GitLab

- Release Please runs as a CI job on the default branch (the `release-please`
  CLI with `--repo-url` and a project access token) and opens the release
  merge request. semantic-release with `@semantic-release/gitlab` is the
  version without a gate.
- GitLab has no built-in title check. Add an MR pipeline job that runs
  commitlint on `$CI_MERGE_REQUEST_TITLE` for squash merges, or on the commit
  range for merge commits.
- The bot token needs `api` and `write_repository` scopes so it can open the
  merge request and push tags.

## Bitbucket

- Release Please has no native Bitbucket support, and the community wrappers
  break easily. Use semantic-release (with no gate) or Commitizen (`cz bump`
  in a manual pipeline step, which gives a human gate) in Bitbucket Pipelines.
- There is no built-in title check either. A PR pipeline step can check
  `$BITBUCKET_PR_TITLE`, or the commit range, with commitlint or `cz check`.
- The bot needs write access to push the bump commit and the tags.
