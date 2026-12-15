---
name: sw-setup
description: Print one environment-readiness table for the project's development/test setup — vendor/, Node, shopware-cli, the KB MCP, the acceptance-test project, Playwright browsers, its .env, per-plugin test scaffolding, the project wiki, `.gitignore` and whether the SW AH npm packages are current, plus the installer CLI's own configuration/drift status. Stops when every row is ticked. When rows are missing, asks one yes/no question and delegates the fix to the installer CLI. Use when asked to set up the project, check if the environment is ready, or bootstrap the tests. Never designs, implements or verifies a feature itself — that's sw-design-solution, sw-implement-feature and sw-verify-feature; run this one up front, before them. Never writes a coding agent's configuration file itself — that's the installer CLI.
when_to_use: Trigger phrases — "set up the project", "is the environment ready", "bootstrap the tests", "sw-setup".
allowed-tools: Read Glob Grep AskUserQuestion Skill Bash mcp__ShopwareDevKnowledgeBase__kb_status Bash(npx -y @shopware-ag/sw-agentic-harness@0.1.20 *)
---

# sw-setup

> **Names.** Sub-agents and skills are named here without a prefix. When the host lists them with a plugin prefix (`<plugin>:<name>`), call the listed name. Name not found → retry once with the listed name that ends in `:<name>`.

One readiness table for this project's development/test environment. No
arguments. Read-only by default; writes only after the user answers yes.

## This file is a stub

The harness ships as an npm package with an installer CLI
(`@shopware-ag/sw-agentic-harness`) that owns every write
to a host's configuration. Do not follow this file's workflow or rule-list
instructions as the protocol for what gets installed or how — an installed
copy of this skill can go stale while the CLI does not. For the current
source of truth, run:

```
npx -y @shopware-ag/sw-agentic-harness@0.1.20 guide
```

This skill only renders the CLI's output as a table and relays its one
question; it never restates or re-implements the install protocol.

## Called from other skills

`reference/callers.md` — which skills invoke this one, and which do not.

## Procedure

### 1. Status

Run:

```
npx -y @shopware-ag/sw-agentic-harness@0.1.20 status --json
```

`--json` is mandatory for every call this skill makes: without it the CLI
prints a human summary, not the object below. It prints one JSON object
(`ok`, `next_step`, `help`, `targets`, `detected[]`, `agents[]`, `drift[]`,
`entry_files[]`, `hooks[]`, `codex_trust`, `user_scope_install`, `warnings[]`). First settle the target agents
and the harness mode (`reference/rows.md`, Target agents and Harness mode); alongside, run every environment row's
check from `reference/rows.md` — read-only, seconds each: file/directory
existence, one version command, one `kb_status` call, one `npm view` registry
lookup (Package updates row) — the one part of step 1 that touches the
network, so it is the slow part. Never write, never install, never ask a
question in this step.

Print one checkbox list, one line per row — the environment rows first, then
one line per configuration item the CLI's `agents[]`/`drift[]` reports:

```
- [x] vendor/ — shopware/core 6.7.13.0
- [ ] vendor/ — vendor/bin/phpunit missing (tree built --no-dev)
- [ ] Node — 18.x (need >= 20)
- [x] shopware-cli — 0.16.10
- [x] KB MCP — platform: implemented
- [ ] Acceptance-test project — tests/acceptance/ missing
- [ ] Playwright browsers — not installed
- [ ] ATS env — tests/acceptance/.env missing
- [x] Plugin tests — AhCheckout: phpunit + jest ok
- [ ] Project wiki — docs/project-wiki/ missing
- [ ] Package updates — harness 0.1.0 → 0.1.3
- [x] Target agents — claude-code (in the lock)
- [x] Harness mode — plugin
- [ ] Agent entry files — not installed (AGENTS.md)
- [x] Research sub-agent routing — installed (claude-code, codex)
- [ ] Codex trusts this project — no
- [ ] Leftover user-level install — 0.1.12
- [ ] Installer config — .mcp.json entry: drift
```

Per-plugin rows print one line per directory under `custom/plugins/`, e.g.
`- [ ] Plugin tests — AcmeFeature: jest.admin.config.js missing`.

### 2. All ticked

Print one closing line: `Environment ready.` Stop. No question.

### 3. Missing rows

For a missing environment row, research only what it needs: the guideline
sections `reference/rows.md` cites for that row, `compose.yaml` for the
service name, `custom/plugins/*` names for per-plugin rows.

For a missing/drifted configuration row, do not research or plan the fix
yourself — the CLI's `plan` command already has it (except the no-lock project
step, which skips `plan`: `reference/rows.md`, Harness mode):

```
npx -y @shopware-ag/sw-agentic-harness@0.1.20 plan --json
```

List the concrete steps in plain words: environment-row fixes in order
(vendor/ → KB MCP → Acceptance-test project →
Playwright browsers → ATS env → Plugin tests → Project wiki), then the CLI's
planned configuration changes last. Skip any row already ticked. A newer
harness on npm (Package updates) is no step here; it is its own option below.

Before the question, print what the CLI will write into the agents' own files
(`reference/rows.md`, Agent entry files): the entry-files table, the router
text verbatim, each hook's exact command. A first install (no target
agents in the lock) puts its proposed agents in the question too. No lock and
the skill runs from the plugin: the question offers the project step
(`reference/rows.md`, Harness mode).

Ask exactly one question: "Do this and that?" with the steps spelled out in
plain words (no command dump). Ask the user with a structured question tool
if you have one (Claude Code: `AskUserQuestion`; Codex: `request_user_input`,
which is non-blocking outside Plan mode — so end the turn after asking).
Options:
- **Yes, run it** — run the environment-row fixes in order, then
  `npx -y @shopware-ag/sw-agentic-harness@0.1.20 apply --yes --json`
  (plus one `--agent <id>` per proposed agent on a first install; the project
  step instead of it in plugin mode, per `reference/rows.md`) for the
  configuration changes, then re-run step 1 and print the final table.
- **Update the harness** — offered only when Package updates is unticked,
  naming both versions; run the row's fix, then tell the user to run `sw-setup` again. Never run
  without this choice.
- **Remove the leftover user-level install** — offered only when that row is
  unticked (`reference/rows.md`, Harness mode).
- **No, stop** — stop; the table from step 1 is already on screen.

### 4. Rules

Read `reference/rules.md` before step 3 and follow it.

### 5. Report

Print the final table (from step 1, or re-run after step 3's fix), then one
line:
- `Ready for: design · implement · verify` when every row is ticked, or
- the first row still unticked and which skills it blocks, per
  `reference/rows.md`'s "Blocks" line for that row (environment rows), or the
  CLI's own `next_step` (configuration rows) — e.g. `Blocked: vendor/ —
  blocks sw-design-solution, sw-implement-feature, sw-verify-feature`.

## Reference files

`reference/rows.md` — target agents, the eleven environment rows (check,
"ticked", fix, what the row blocks) and the entry-file and hook rows. Other
configuration state comes from the installer CLI's `status`/`plan`/`apply`.
