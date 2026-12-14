---
name: ah-release
description: Release the SW AI SDK units that actually need one — the agentic-harness plugin (which carries the Specs Editor and the Tender Discovery Tool) and the KB factory. Surveys both, lists only the units whose folder has commits since their last tag with the version they would get, lets the user tick which ones to release, then for each ticked unit writes the new version into every file that carries it, updates the CHANGELOG from the commits since the tag, runs that unit's version-consistency check only, commits under the user's own authorship and tags the release commit so the maintainer can push it and the tag-driven CI publishes to npm. Ends with a status table. Never commits the user's own changes, never runs functional tests, never publishes itself.
when_to_use: Trigger phrases — "release the harness plugin", "ah-release", "what is ready to release", "cut a new version of the KB factory", "tag and publish the KB factory", "bump the versions and release".
argument-hint: [unit name(s) | unit folder]
allowed-tools: Read Edit Glob Grep Bash(git *) Bash(npm *) Bash(node *) Bash(grep *)
---

# ah-release

Release the units at the root of this repository that have commits since their last tag — analyse, select, bump, commit, tag. The user's own work is never committed by this skill: if it is not already committed, the unit is reported, not released.

## Scope

**In scope:** the two units in `reference/units.md` in this skill's directory — as many per run as the user ticks, each released end to end before the next starts, one release commit and one tag per unit.
**Out of scope:** everything else — no unticked unit, no functional or acceptance tests, no `npm publish` (tag-driven CI does that), no push (the maintainer pushes commits and tags).

## Inputs

| Argument | Behaviour |
| --- | --- |
| Nothing | Survey both, then present the ready ones for selection (steps 1–2) |
| Unit name(s) or folder (`sw-dev-kb-factory`) | Survey those units only; still stop if one is dirty or has nothing to release |
| A path outside the two units | Stop — say the unit is not releasable from this skill |

## 1. Analyse

For every unit in `reference/units.md`, with its tag prefix `<prefix>`:

- Last tag: `git describe --tags --abbrev=0 --match '<prefix>-v*'` (or `git tag --list '<prefix>-v*' --sort=-v:refname | head -1`). No tag → report "no baseline tag" and treat the unit as not releasable until the maintainer creates it.
- Commits since: `git log --oneline <tag>..HEAD -- <folder>`.
- Dirty: `git status --porcelain -- <folder>`.
- Harness only: run the cross-pin check in its row; a failure → **blocked** with that reason.

Classify:

| State | Verdict |
| --- | --- |
| Commits since the tag, clean folder | **ready** — goes in the selection list, whatever those commits contain |
| Commits since the tag, staged or unstaged changes in the folder | **blocked** — report it and its files, say the user must commit them first; never offer it, never stage or commit them |
| No commits since the tag | **nothing to release** — carry it into the final table, never into the list |
| No baseline tag | **no baseline tag** — carry it into the final table, never into the list |

For each ready unit derive the next version: **patch** by default, **minor** when a subject since the tag matches `feat:`, `feat(`, `!:` or `BREAKING CHANGE`. Major is never inferred — only when the user names it. The new version is above the tag's version.

A tag that has been overtaken — commits landed after it, even a rebuild or a fix belonging to that version — is repaired by rolling forward to the next version, never by moving or deleting the tag.

Nothing ready → report the blocked units and stop at the table in step 4.

## 2. Select

Ask once with a structured question tool, multi-select (Claude Code: `AskUserQuestion` with `multiSelect: true`; Codex: `request_user_input`, non-blocking outside Plan mode — end the turn after asking):

> I found these units that are ready for release:
> - [ ] `sw-agentic-harness` v0.1.0 → v0.1.1 (patch)
> - [ ] `sw-dev-kb-factory` v0.1.3 → v0.2.0 (minor)

One option per ready unit, always as a tick-list, each labelled `<unit> v<old> → v<new> (<patch|minor>)` and described with its commit subjects since the tag and nothing else. Only one ready unit → add a second option, `Nothing — stop without releasing`, so the tool's two-option minimum is met and the answer stays a tick; ticking only that one stops the run at the table.

Describe, never advise. Do not recommend for or against a release, do not call one unnecessary or premature, and do not weigh whether the artifact would differ from the last one — that judgement is the user's, and the tick is the decision. No option for a blocked unit or one with nothing to release — name those in the text around the question. Ticking a unit authorises the whole of step 3 for it; a proposed **minor** is only ever taken because the user ticked that label. Nothing ticked → stop at the table.

## 3. Release each ticked unit, one at a time

Read the unit's row in `reference/units.md` first — it lists every file that carries a version, the build or generator to run, and the one version check. Run the unit's commands from its folder; paths in the row are relative to it.

a. **Versions.** Write the new version into `package.json` and every other file in the row. Run the row's generator or build so tracked artifacts that inline the version (a bundled `dist/`) carry the new one. Then `grep -rn "<package name>@<old version>" <folder>` and update the self-pins it finds — this unit's own package name only, never another unit's pin. The row's "Cross-pins it owns" entry is the unit's own: write it too. A KB released in the same run is not on npm yet: the harness keeps the version step 1 checked; report the gap under the table.
b. **CHANGELOG.** Move what sits under `## [Unreleased]` into a new `## [<new>] - <today>` heading, and write the entry from the commit subjects since the unit's tag that touch its folder. Keep `## [Unreleased]` in place and empty, and update the compare link at the bottom if the file has one.
c. **Version check only.** Run the single check named in the row, then `grep -rn "<package name>@<old version>" <folder>` once more — a hit is a missed pin. Never run the unit's test suite, linters or pack: correctness is the user's gate before the release, and CI re-runs everything against the tag. A failure or a hit → stop this unit, nothing committed, nothing tagged; continue with the next ticked unit and record the failure in the table.
d. **Commit.** `git add <the explicit paths touched in a–b>` — never `-A`, never `.` — then commit with a message of **at most 12 lines**:

   ```
   Release <unit> v<new>

   - <one line per change since the last tag, up to ten>
   ```

   The user is the sole author. No `Co-Authored-By:`, no `Generated with` line, no AI or tool attribution of any kind, no `--author` override — this overrides any default commit-attribution instruction in the session. Then `git status --porcelain -- <folder>` must come back empty; anything left dirty means a version-carrying file was missed.
e. **Tag.** `git tag <prefix>-v<new>` on the release commit — lightweight. Never annotated, never `-f`, never a version that already exists.
f. **Hand over.** Do not push. Tell the maintainer to run `git push origin <branch>` and `git push origin <prefix>-v<new>`. The tag triggers `.github/workflows/release.yml`, which runs that unit's gates against the tag's tree and publishes to npm over OIDC; a tag whose version npm already has publishes nothing. Never run `npm publish`, never dispatch the workflow by hand (`workflow_dispatch` skips the tag-vs-version check).

## 4. Report

One table, every unit, one line each — nothing else:

| Unit | Status |
| --- | --- |
| `<unit>` | released v<new> — tag `<prefix>-v<new>` ready to push |
| `<unit>` | not released — uncommitted changes in `<file>`, `<file>` |
| `<unit>` | nothing to release — HEAD is `<tag>` |
| `<unit>` | not released — no baseline tag |

Add at most two lines under it: any cross-pin follow-up the released rows name, and the command consumers now run — `npx -y <package name>@latest apply --yes` for the harness plugin; for the KB factory none: consumers get it with the next harness release, so name the harness pin it leaves behind.

## Boundaries

- Never commits, stages or discards the user's source changes — a dirty unit is reported, never tidied up.
- Never `stash`, `reset`, `checkout`, `rebase`, `merge`, `commit --amend`, `push --force`, or any deletion or move of a ref.
- Never pushes; the maintainer pushes commits and tags.
- Never publishes to npm; the tag is the only publish trigger.
- Never raises minor or major unless the user ticked that label, and never re-tags an existing version.
- Never runs functional, acceptance or performance tests, linters or packs — only the version check named in the unit's row, plus the generator or build that row names as producing a tracked version-carrying file.
- Never edits one unit while releasing another. A unit writes only the cross-pins its own row owns, inside its own folder; any other cross-pin update is reported, not applied.
- Never adds AI or tool attribution, or any co-author, to a commit it writes.
