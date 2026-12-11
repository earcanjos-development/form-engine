# Concepts

> Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound and ce-compound-refresh process learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Packages

### Source condition
A package export condition that resolves an @earcanjos import to the package's TypeScript source instead of its built output.
*Avoid:* source mode, source entry

Consumers inside the workspace (and any consumer that opts in) set the condition and exercise the source directly; everyone else, including registry installs, resolves the built output because the condition is simply not set for them. A package whose source sits one directory deeper than its built file can keep one relative import specifier valid in both modes — the specifier hops the same distance to the same target from either entry point.

### Linked version
The one version number every published package in the family carries; a release bumps them all together, so no package ever drifts ahead of its siblings.
*Avoid:* shared version

Cross-package dependency ranges stay satisfiable because every package's declared siblings resolve at the same version the rest of the family publishes. The release tooling and the release-config test enforce the link; a version edit anywhere else is drift the test catches.

### Umbrella package
The package that re-exports every runtime package's exports, so one install pulls the whole engine.

Build-side packages are excluded from it on purpose: they exist for build configuration, not for application runtime, and re-exporting them would pull build tooling into consumer installs.
