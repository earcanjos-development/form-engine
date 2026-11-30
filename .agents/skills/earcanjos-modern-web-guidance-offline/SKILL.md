---
name: earcanjos-modern-web-guidance-offline
description: Read modern-web-guidance guides from the installed skill's own guides/ folder when its npx search or retrieve cannot run (no network, sandbox, approval wall). Use together with mwg-modern-web-guidance whenever that skill's npx command fails, hangs or is not allowed.
---

# modern-web-guidance-offline

Extends the upstream `modern-web-guidance` skill from
GoogleChrome/modern-web-guidance (installed as `mwg-modern-web-guidance`).
Follow that skill for when to search, how to word a query, how to check the
code against a guide and how to disclose what you used. This skill covers only
the case where its `npx` commands cannot run. Do not copy the upstream text
here, and do not edit the upstream skill: a reinstall overwrites it.

## Install

Install it next to the upstream skill, from the project root:

```sh
npm run skills:add -- GoogleChrome/modern-web-guidance --skill modern-web-guidance --rename mwg-modern-web-guidance -y
npm run skills:add -- earcanjos-development/skills --skill modern-web-guidance-offline --rename earcanjos-modern-web-guidance-offline -y
```

Without the `skills:*` scripts, run `DISABLE_TELEMETRY=1 npx skills add` with the
same arguments plus `--agent <agents>`. Update the upstream skill by
reinstalling it, never by editing it.

## Where the guides are

The upstream skill ships its corpus next to its `SKILL.md`:
`guides/<topic>/<id>.md`. The file name without `.md` is the id that
`retrieve` takes. The first `# ` line is the title, and the `## Overview`
section says what the guide is for.

Find the installed upstream skill folder, then work inside its `guides/`.
It is the skills folder whose name ends in `modern-web-guidance` and has a
`guides/` subfolder (`mwg-modern-web-guidance` when installed with our
prefix). The install rewrites only the `name:` line, so the folder name is
the reliable mark.

## Offline flow

1. Try upstream first, once: `npx --offline -y modern-web-guidance@latest search "<query>"`.
   It works when npx has the package cached.
2. Otherwise search the files. List titles with
   `grep -m1 '^# ' guides/*/*.md`, or search the text for the platform
   feature or UI noun you would have searched for (`dialog`, `popover`,
   `container query`). Judge matches by title and overview, as upstream says
   to judge search results.
3. Read each matching guide in full with the file-reading tool. Also read the
   discipline guide for the area (`guides/<topic>/<topic>.md`, for example
   `css`, `forms`, `accessibility`), as upstream asks of `retrieve`.
4. Disclose as upstream says, with the guide ids. Say that the guides came
   from the local corpus, and give the upstream skill's pinned commit from the
   project's `skills-lock.json` so a reader knows how old they are.

If `guides/` is missing, the project does not commit it. Restore the
project's skills from its lock (for example `npx skills experimental_install`),
or go on without the guide and say which topics you could not check.

## Do not

- Do not invent ids or quotes. Only ids that exist as files count.
- Do not write an index, cache or validator into the upstream folder. The
  files already are the index, and anything added there is lost on update.
- Do not drop or change upstream's `--skill-version` token. Upstream sets it
  per release.
- If a guide's `retrieve "<id>"` reference has no file, or a guide is broken,
  report it upstream. Do not patch it locally.
