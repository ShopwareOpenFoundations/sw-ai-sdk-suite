---
title: Installer CLI
parent: Reference
nav_order: 1
description: Every installer command, flag and exit code, and every file and setting the installer writes.
---

# Installer CLI
{: .no_toc }

Everything the installer does, for lookup. For the install path itself, see
[Installation & setup](../setup/installation.md).
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## The installer CLI

All commands run as:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest <command> [flags]
```

### Commands

| Command | What it does | Writes |
| --- | --- | --- |
| `install` | Installs into the resolved coding agents. The same as `apply --yes` | yes |
| `agents` | Shows, or with `--agent` sets, the coding agents this project targets | only `targets` in the lock |
| `status` | The target agents, what is installed, what drifted, and each agent's `skills_dir` | no |
| `plan` | The exact changes, written as a diff | no |
| `apply --yes` | Performs them. The scriptable name of `install`, for re-runs and repairs | yes |
| `uninstall --yes` | Removes the harness, its tool state and temp files. See [Uninstallation](../setup/uninstallation.md) | yes |
| `guide` | Prints the install protocol, the single source of truth for skills and agents | no |
| `sw-specs-editor <command>` | The [Specs Editor](../components/specs-editor.md); `sw-specs-editor guide` lists its commands | session state only |
| `sw-tender-discovery-tool <command>` | The [Tender Discovery Tool](../components/tender-discovery-tool.md); `sw-tender-discovery-tool guide` lists its commands | tool state and exports |

### Flags

| Flag | Default | Meaning |
| --- | --- | --- |
| `--agent claude-code\|codex\|copilot\|cursor` | resolved as above | Select a coding agent. Repeatable. Not accepted by `uninstall` |
| `--scope project\|user` | `project` | `user` is accepted only by `uninstall`, to remove a user-level install from an earlier release |
| `--root <path>` | current directory | The project root to work on |
| `--yes` | | Required by `apply` and `uninstall`. `install` implies it |
| `--config-only` | | With `apply`: write only the configuration, no skills or sub-agents. The project step for the Claude Code plugin |
| `--switch` | | With `apply`: move Claude Code between the installer copy and the plugin |
| `--json` | | Print the result object instead of the human summary |
| `--verbose` | | Keep the human summary and add the per-file detail |

### Output and exit codes

`install`, `status`, `plan` and `uninstall` print a short human summary: what
changed, grouped by coding agent, and the restart each one needs. When nothing
changed, that is a single line. Conflicts, drift and manual steps are always
shown in full, with the file and the remedy.

`--json` prints exactly one JSON object instead: the same body with the
per-file detail, a `next_step` on every success and a `help` array of runnable
commands on every error. **Anything that parses the output must pass
`--json`.**

| Exit code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | The work could not be done |
| `2` | Usage error, including `install` or `apply` with no agent to resolve |

## What the installer writes

![What the installer writes into the repository, per coding agent](../assets/diagrams/what-it-writes.svg)

| Coding agent | Skills | Sub-agents | MCP servers | Settings |
| --- | --- | --- | --- | --- |
| Claude Code | `.claude/skills/` | `.claude/agents/` | `.mcp.json` | `.claude/settings.json` |
| Codex | `.agents/skills/` | `.codex/agents/*.toml` | `.codex/config.toml` | `.codex/config.toml` |
| GitHub Copilot | `.github/skills/` | `.github/agents/*.agent.md` | `.mcp.json`, `.vscode/mcp.json` | |
| Cursor | reads Claude Code's | reads Claude Code's | `.cursor/mcp.json` | |

### The router block in your entry files

A general-purpose agent only follows the knowledge-base, wiki and guideline
discipline once an `sw-*` skill starts. In plain plan mode, and in the research
sub-agents it spawns, it reads code instead. The router closes that gap: about
20 lines that say which source answers which question (the project wiki for
features, the knowledge base for stock behaviour, guidelines and ADRs for
architecture and code) and how to cite them.

The block sits inside a managed fence (`<!-- >>> managed by … block=harness -->`)
in the entry file each agent already reads. The rest of the file is untouched.

| Coding agent | Block goes into (first match wins) |
| --- | --- |
| Claude Code | the `AGENTS.md` that a `CLAUDE.md` imports with `@AGENTS.md`; else root `CLAUDE.md`; else `.claude/CLAUDE.md`; else, with only `CLAUDE.local.md`, a new root `CLAUDE.md`; else `AGENTS.md` |
| Codex | `AGENTS.md` (a root `AGENTS.override.md` replaces it for Codex: the installer warns) |
| GitHub Copilot | `.github/copilot-instructions.md`; else `AGENTS.md` |
| Cursor | root `AGENTS.md`; else its own `.cursor/rules/sw-shopware-knowledge.mdc` with `alwaysApply: true` |

- A project with only `AGENTS.md` never gets a `CLAUDE.md`.
- `CLAUDE.local.md` and `AGENTS.override.md` are never written. A symlinked
  `CLAUDE.md` is left untouched and the block goes to `AGENTS.md`.
- The target is resolved again on every run. Add a `CLAUDE.md` later and Claude
  Code's block moves there; the block left behind is removed.

### The research sub-agent hook

A `SubagentStart` hook injects the same router into research sub-agents. It is
one zero-dependency Node script, `sw-knowledge-routing.mjs`, that prints the
router and always exits 0.

| Coding agent | Script | Registered in | Fires for |
| --- | --- | --- | --- |
| Claude Code | `.claude/hooks/` | `.claude/settings.json`, matcher `Explore\|Plan` | Explore and Plan |
| Codex | `.codex/hooks/` | `.codex/hooks.json`, no matcher | every sub-agent type |

Your own hooks stay; ours sits beside them. Claude Code runs the hook only in a
trusted workspace. Codex asks each user to approve it once with `/hooks`, and
the project must be trusted.

### MCP servers and permission rules

The installer registers two MCP servers in each agent's own MCP config:

- `ShopwareDevKnowledgeBase`, the Shopware knowledge-base server.
- `playwright`, the browser driver the verification skills use.

The knowledge-base entry passes `--project-wiki docs/project-wiki`, relative to
the project root, unless you install with `--project-wiki <path>`. Codex
expands no variables, so the path is a literal, and relative so the committed
configuration is the same on every machine. In `.codex/config.toml` the
knowledge-base tools are pre-approved, because the server is read-only; other
servers still ask.

Both servers are registered at an exact version, not `@latest`: they move with
the harness, through `install` or `apply --yes`, never on an agent launch. The
same holds for the skills: every call an installed skill makes runs
`@shopware-ag/sw-agentic-harness@<version>`, the version that installed it.

For Claude Code it merges these permission rules into `.claude/settings.json`
(for Codex, into `.codex/config.toml`):

```json
{
  "permissions": {
    "deny": [
      "Edit(vendor/**)",
      "Edit(public/theme/**)",
      "Edit(public/bundles/**)",
      "Edit(custom/**/Resources/app/storefront/dist/**)",
      "Edit(custom/**/Resources/public/**)",
      "Bash(shopware-cli project ci*)"
    ],
    "allow": ["Bash(grep *)"]
  }
}
```

- **`vendor/**`**: core edits are lost on the next `composer update` and break
  every other extension. The correct move is always `sw_extends` from your
  plugin.
- **`public/theme/**`, `public/bundles/**`, `dist/`, `Resources/public/`**:
  compiled output, overwritten by the next `theme:compile` or asset build.
- **`shopware-cli project ci`**: a CI build step; run against a working tree it
  deletes source files.

It also sets `sandbox.network.allowLocalBinding`, which the two editors need
for their local servers.

{: .tip }
If your team uses enterprise managed settings, put the same `deny` array there
instead. It then applies to every repository without per-repository commits.

### The lock file

The installer records what it wrote, the target agents and the rules you
declined in one file, `.agents/sw-agentic-harness.lock`, in the project root.

- **Commit it** with the installed skills, agents and configuration: one
  install then serves every developer, and an update is a change to commit. It
  is never gitignored.
- It holds no per-machine value (no timestamp, platform or absolute path), so
  two installs of the same version into different folders give byte-identical
  files. Text files are hashed with LF line endings, so a checkout with
  `core.autocrlf=true` reports no drift.
- The install creates `.agents/` only when it is missing, and `uninstall`
  removes it only then, once it is empty.
- A `--scope user` install writes its lock to `~/.agents/sw-agentic-harness.lock`,
  which is never committed.

### Tool state

The Specs Editor, the Tender Discovery Tool and `sw-verify-feature-ac-tests`
write their state to `var/.sw-agentic-harness/<tool>/`
(`sw-specs-editor/`, `sw-tender-discovery-tool/`, `sw-verify-feature/`), never
committed. A Shopware project's `/var/*` rule already ignores it; a root
without such a rule gets one managed `.gitignore` block listing only
`/var/.sw-agentic-harness/`. Apart from that block and the lock, the harness
writes nothing else into the project.

The root of a tool is the folder it is started in, and it must hold the lock.
Nothing walks up the folder tree, `--root` overrides the root, and a tool
started elsewhere refuses with one message. A user-scope lock in `~/.agents/`
never makes your home directory a root.

### What it will not do

- **It never overwrites a file it did not install.** A different file already
  at one of its paths is reported as a conflict and left alone.
- **It never overwrites your edits.** A file you changed after install is
  reported as drift and skipped on every later run.
- **It never removes or loosens an existing rule.** Permission lists are
  merged. A rule you delete after install is remembered as declined and never
  added back.
- **It never rewrites a config with comments.** A JSONC `.vscode/mcp.json`
  becomes a manual step with the exact snippet to add.
- **It never writes through a symlink.** A symlinked target is reported as a
  conflict.
- **It writes atomically.** Every file goes to a temporary file first and is
  then renamed, so an interrupted run cannot truncate your settings.

## For skills and automation

The `sw-setup` skill is a stub: it runs `status --json`, renders the table,
asks once and runs `apply --yes --json`. It restates none of the install
protocol, because an installed skill file can go stale while the CLI cannot.
Anything that needs the protocol runs:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest guide
```
