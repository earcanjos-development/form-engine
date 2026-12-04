# npm: publishing packages from the release workflow

The release workflow publishes to npm with trusted publishing (OIDC): no npm
token in GitHub, and every version gets a provenance attestation. npm allows
one trusted publisher per package: one repo, one workflow file, optionally one
GitHub Environment.

## The publish job

Run it in the release workflow, after the release is created (a tag pushed by
`GITHUB_TOKEN` starts no other workflow). The shape that works in a
multi-package repo:

```yaml
  publish:
    needs: [release-please, checks]
    if: >-
      !cancelled() && needs.release-please.outputs.releases_created == 'true'
      && (needs.checks.result == 'success' || needs.checks.result == 'skipped')
    runs-on: ubuntu-latest
    environment: npm
    permissions:
      contents: read
      id-token: write # trusted publishing and provenance
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: .nvmrc
          registry-url: https://registry.npmjs.org
      - run: npm ci
      - run: npm run build
      - env:
          PATHS: ${{ needs.release-please.outputs.paths_released }}
        run: |
          failed=0
          for path in packages/a packages/b; do   # dependencies first
            echo "$PATHS" | grep -q "\"$path\"" || continue
            name="$(node -p "require('./$path/package.json').name")"
            version="$(node -p "require('./$path/package.json').version")"
            if ! npm view "$name" name >/dev/null 2>&1; then
              echo "::error::$name is not on npm yet: publish it once by hand, set trust, re-run."
              failed=1; continue
            fi
            if npm view "$name@$version" version >/dev/null 2>&1; then
              echo "$name@$version already on npm"; continue
            fi
            npm publish --workspace "$path"
          done
          exit "$failed"
```

- Publish in dependency order, so a package never points at a version that
  is not on npm yet.
- Skipping versions already on npm makes a re-run of a half-failed job safe.
- Each package's `package.json` sets
  `"publishConfig": { "access": "public", "provenance": true }`.
- The GitHub Environment (`npm`) gives the job its own approval rule and
  history, and it is part of the trust setting on npm.

## A new package

Trusted publishing cannot create a package: the first publish fails with
E404 (form-pwa, 2026-12-02). In the PR that adds the package to the release
config, and before merging the release PR that first ships it:

1. Publish once by hand, logged in with 2FA:
   `npm publish --workspace <path> --access public --provenance=false`.
2. Set the trusted publisher (npm 11.15 or later, logged in, 2FA):

   ```bash
   npm trust github <pkg> --repo <owner>/<repo> --file release-please.yml \
     --env npm --allow-publish --yes
   npm trust list <pkg> --json   # check
   ```

   A new trusted publisher that publishes nothing within 2 days expires, so
   set it shortly before the release, not weeks ahead. If your organization
   keeps a list of trusted publishers with a script that sets them, add the
   package to the list and run the script instead.
3. Lock the package to trusted publishing: package page, Settings,
   Publishing access, "Require two-factor authentication and disallow
   tokens", or `npm access set mfa=publish <pkg> --otp <code>`. Publishing
   from the workflow keeps working; tokens stop working.

## It's working if

- The package page on npm shows the provenance badge for the new version,
  linking to the workflow run.
- No `NPM_TOKEN` secret exists in the repo or its environments.
- `npm trust list <pkg>` names the repo, the workflow file and the
  environment.
