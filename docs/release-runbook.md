# Release runbook

One procedure for a release that does not go to plan. The rules live in
[`packages/README.md`](../packages/README.md#publishing) and
[`AGENTS.md`](../AGENTS.md); the trust-configuration background lives in
[the trusted-publisher learning](solutions/workflow-issues/npm-trusted-publisher-activation.md).

A release is driven by `.github/workflows/release-please.yml`: Release Please
opens one release PR, merging it tags and creates GitHub releases, the
`checks` job runs the gates, and the `publish` job publishes each released
package to npm, dependencies first, with provenance (OIDC trusted publishing,
no token).

## Diagnosis commands

Trusted-publisher reads are auth-gated. `npm login` first either way: with no
token in the npm config the read returns
`401 Unauthorized - GET /-/package/@earcanjos%2f<name>/trust`; with a stored
token it returns `EOTP` and prints a browser-authentication URL.

```bash
npm login                                      # required before either read
npm trust list @earcanjos/<pkg>                # trusted-publisher config and permissions
npm stage list @earcanjos/<pkg>                # whether a staged placeholder is still staged
```

`npm trust --help` also lists `--allow-publish` and `--allow-stage-publish`.
Configurations created after 2026-09-03 default to `npm stage publish` only,
which makes the workflow's `npm publish` fail; a configuration that permits
both reports permissions `publish, stage publish`. `npm trust list` does not
expose the creation date; use npmjs.com > Settings > Trusted publishing when
the date matters.

Reading for `@earcanjos/form-xlsx` on 2026-12-14 (recorded in
[`HANDOFF.md`](../HANDOFF.md)): repository `earcanjos-development/form-engine`,
workflow `release-please.yml`, environment `npm`, permissions
`publish, stage publish` — allow-publish, not stage-only.

## Verify by the publish log line

The publish job's log line `+ @earcanjos/<pkg>@<version>` is the verdict.
Do not trust `npm view` alone: the registry metadata index lags a fresh
publish by minutes, which is also why the loop treats
`cannot publish over` / `EPUBLISHCONFLICT` as a clean skip instead of a
failure. After the registry settles, provenance can be checked with:

```bash
curl -s "https://registry.npmjs.org/@earcanjos/<pkg>/<version>" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const p=JSON.parse(s);console.log(p.version,p.dist&&p.dist.attestations?Object.keys(p.dist.attestations):"no attestations")})'
```

## Failure cases

### 1. New package (not on npm yet)

Trusted publishing cannot create a package. The first publish is done once by
hand, then the trusted-publisher configuration is created, then the real
publish must go through this workflow within **2 days** or npm expires the
configuration unvalidated.

1. First release PR merges; the publish job stops on the new package with the
   `is not on npm yet` error.
2. Publish that version once by hand (build first; `--provenance=false`):

   ```bash
   npm ci && npm run build
   npm publish --workspace packages/<name> --provenance=false
   ```

3. Add the package to `sources/npm-packages.json` in
   `earcanjos-development/skills`, then create the trust configuration there:

   ```bash
   node scripts/npm-trust.mjs --apply
   ```

4. Make sure the configuration allows `npm publish` (not only
   `npm stage publish`): check `npm trust list @earcanjos/<pkg>` after
   `npm login`; re-create it with `npm publish` allowed if it is stage-only.
5. Re-run the failed publish job within the 2-day window:

   ```bash
   gh run rerun <run-id> --failed
   ```

   The job skips the version already on npm and publishes the rest; confirm
   `+ @earcanjos/<pkg>@<version>` in the log.

### 2. Expired or pending trust configuration

Symptom: the publish job fails with
`E404 Not Found - PUT .../@earcanjos%2f<pkg>` because a configuration that was
never validated through a trusted publish expired.

1. Run `npm login` and `npm trust list @earcanjos/<pkg>` to read the current
   state and permissions.
2. **Gate the recovery on `allow-publish`.** Before planning a trusted patch
   release, confirm the configuration reports `publish` (allow-publish) and is
   not stage-only. If only `npm stage publish` is allowed, the recovery is a
   configuration change first — re-create the configuration with `npm publish`
   allowed (or pass `--allow-publish` per `npm trust --help`) — and only then
   the patch release. A stage-only configuration makes the workflow's
   `npm publish` fail, which is the incident this gate prevents.
3. Re-create an expired configuration with the exact binding values: repository
   `earcanjos-development/form-engine`, workflow
   `.github/workflows/release-please.yml`, environment `npm`, with
   `npm publish` allowed.
4. Recovery: force a patch release (`Actions > Release Please > Run workflow`,
   `bump = patch`) and let the workflow publish the package through OIDC; or,
   when no release is needed yet, re-create the configuration immediately
   before the next real release. Confirm `+ @earcanjos/<pkg>@<version>` in the
   log and the `dist.attestations` entry above.

Precedent: the 2026-12-14 read showed `@earcanjos/form-xlsx` at
`publish, stage publish`; the 0.5.1 release published all nine packages through
the workflow with SLSA provenance.

### 3. Partial wave

Symptom: some packages in a release wave published and one failed (for
example the new-package or expired-trust case above).

Recovery is one idempotent command:

```bash
gh run rerun <run-id> --failed
```

The publish loop's registry-authoritative guard treats the already-published
siblings' `cannot publish over` conflict as a clean skip, so only the missing
package publishes. Confirm one `+ name@version` line for the missing package
and the "already on npm" skip lines for the siblings; the job exits 0.

### 4. Forced bump

`Actions > Release Please > Run workflow` with `bump` set to `patch`, `minor`
or `major` runs the `release-as` job: it computes the next version, commits an
empty `chore: release <version>` commit with a `Release-As: <version>`
trailer to `main`, and pushes. The release PR then carries that version.

The active `main` ruleset requires the `ci-result` check and its only bypass
actor is the Repository admin role (`RepositoryRole` id 5,
`bypass_mode: always`). The push needs `RELEASE_TOKEN` set to a fine-grained
PAT of an admin user with contents and pull requests: write — a GitHub App
token is an `Integration`, not in the bypass list, and the `github.token`
fallback cannot push to protected `main`. Without a valid `RELEASE_TOKEN` the
forced bump fails on a protected-branch rejection. The bypass means the
Release-As commit skips the required checks by design; the release PR itself
still gets the normal gates before its publish job runs.

Verify the empty commit landed on `main` (`git log -1 --format=%B`) and that
the release PR shows the forced version; after the release PR merges, verify
the publish log lines as above.

## Known changelog artefact

`packages/form-xlsx/CHANGELOG.md` in the 0.5.0 section lists `release 0.2.1`
and `release 0.4.0` under Chores (lines 35–36 at 0.6.1; commits `0484d53` and
`e66e836`). Those are not form-xlsx versions: they are an artefact of the
first release of a new package pulling the family history into its changelog.
Do not treat them as real 0.2.1/0.4.0 releases of form-xlsx. The noise stays
in the generated file (never hand-edit a `CHANGELOG.md`); revisit release-please
configuration only if a second new package repeats it.
