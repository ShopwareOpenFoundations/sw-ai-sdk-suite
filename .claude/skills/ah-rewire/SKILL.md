---
name: ah-rewire
description: Install this repository's SW AI SDK — the two unit folders at the repository root (the harness plugin, which carries the Specs Editor and the Tender Discovery Tool, and the KB factory) — into a Shopware project, so a source edit is live in that project after one run and no npm release. Runs its own script — check the wiring against the unit folders, heal the wiring (or the script) when a unit's structure moved, install every unit into the target through that unit's own installer (the harness for Claude Code, Codex, Cursor and Copilot), rewrite the installed copies to run the unit CLIs from the tree, point every host's KB MCP entry at the tree's bundle, copy `fixtures/shopware-project/specs/*` into the target's `specs/` — and ends with one status table. Not for consumer Shopware projects — that's sw-setup; not for versions, tags or publishing — that's ah-release.
when_to_use: Trigger phrases — "ah-rewire", "rewire the harness", "install the SDK into shopware-project", "refresh the sw-* skills from the plugin", "what state are the SDK components in".
argument-hint: [status | check] [--target <folder>] [--paths auto|relative|absolute] [--force] [--dry-run]
allowed-tools: Read Glob Grep Edit Write AskUserQuestion Bash(node .claude/skills/ah-rewire/scripts/rewire.mjs *) Bash(node --test .claude/skills/ah-rewire/scripts/*)
---

# ah-rewire

Root-only skill for this repository, never shipped. The script `scripts/rewire.mjs` does the mechanical work from `reference/wiring.json`; this procedure supplies the judgement when the unit folders no longer match the wiring.

## Inputs

| Argument | Behaviour |
| --- | --- |
| Nothing | Steps 1–4: check, heal, apply, status |
| `check` | Step 1 only, then report the differences |
| `status` | Step 4 only |
| `--target <folder>` | The Shopware project to install into; default `shopware-project/` at the repository root. The folder must exist (`scripts/init-shopware-project.sh` creates it). Passed to every script call |
| `--paths auto\|relative\|absolute` | How installed copies name a unit CLI. `auto` (default): relative to the target when it sits inside this repository, absolute otherwise. Relative paths work only while the host's cwd is the project root, and keep user paths out of the files; absolute paths work from any cwd. Other hosts' KB entries are always absolute |
| `--force` | Passed to `apply`: discard hand edits in installed copies instead of stopping |
| `--dry-run` | Passed to `apply`: list what would be cleared, write nothing |

## Procedure

1. **Check.** `node .claude/skills/ah-rewire/scripts/rewire.mjs check --target <folder> --json`. Exit 0 → step 3.
2. **Heal.** For each difference, follow its row in `reference/healing.md`: edit `reference/wiring.json` from the `discover --json` facts; edit `scripts/rewire.mjs` and add the case to `scripts/rewire.test.mjs` only when the wiring vocabulary cannot express the change; fix a dangling mention in an `ah-*` skill, `ah-*` agent, `README.md` or `AGENTS.md`; report (never edit) `.claude/settings.json`, `.mcp.json`, a stale KB bundle, or a missing unit folder. After a script edit run `node --test .claude/skills/ah-rewire/scripts/rewire.test.mjs`. Re-run step 1 until it exits 0. Write scope for this step: `.claude/skills/ah-rewire/**` and the reference-fixing targets named above, nothing else.
3. **Apply.** `node .claude/skills/ah-rewire/scripts/rewire.mjs apply --target <folder>` with the given flags. It creates `<target>/var/` when missing, installs every unit into the target, then removes what no unit ships any more (files the installer or this skill wrote, stale KB entries in `.mcp.json`, their lock entries). On every run it also copies `fixtures/shopware-project/specs/*` into `<target>/specs/`, replacing older fixture copies; other files there, such as documents a skill wrote, stay. Exit 1 with `drift:` lines (installed copies edited by hand) or `stray:` lines (files in the `sw-*` tree that no unit ships and this skill never wrote) → ask once (`AskUserQuestion`): *re-run with `--force`* (discard the listed edits, delete the listed strays) or *stop* so the edits can be ported into their unit folder first. Exit 2 → relay the `error:` lines and stop.
4. **Status.** `node .claude/skills/ah-rewire/scripts/rewire.mjs status --target <folder>`.

## Report

Relay the `apply` table and the `status` table verbatim, then: one line per healed file (path and what changed), the `pruned`, `copied` fixture and `deleted stray` lines, the `note:` lines, and the restart line the script prints. Nothing else.

## Boundaries

- Never edits shipped unit content, `.claude/settings*.json`, or an installed `sw-*` copy by hand — the script writes those copies, and a hand edit there is drift the next run reports.
- Never runs git write commands, never builds a unit, never releases (`ah-release`), never runs `sw-setup`.
- Never touches tool state under `var/.sw-agentic-harness/**` or agent memory under `.claude/agent-memory/**` in the target; a stray file is deleted only after the user chose `--force`.
- Expected side effect: the published installer and `sw-setup` report the rewritten copies and the KB MCP entries as drift in the target. That is what keeps them from being overwritten with npm content.
