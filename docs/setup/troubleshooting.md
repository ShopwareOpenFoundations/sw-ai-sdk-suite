---
title: Troubleshooting
parent: Install & maintain
nav_order: 4
description: What conflicts, drift and manual steps mean, and how to fix the common install problems.
---

# Troubleshooting
{: .no_toc }

The installer reports every problem with the file and a remedy. This page
explains the ones you are most likely to meet.
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## Start here

```bash
npx -y @shopware-ag/sw-agentic-harness@latest status --verbose
```

`status` is read-only and always safe. `--verbose` adds the per-file detail.
Then run the `sw-setup` skill in your coding agent: its readiness table covers
the rest of the environment.

## Install problems

| Symptom | What it means | What to do |
| --- | --- | --- |
| Exit code 2 with four `install --agent <a>` commands | No agent was given, the lock names no target agents, there is no lock and no terminal to ask on (CI, or Codex outside Plan mode) | Run one of the printed commands, or add `--agent <a>` yourself |
| `state: "conflict"` | A file the installer did not write already sits at one of its paths, or the path is a symlink. It is never overwritten | Move or delete the existing file, or leave that agent out of the run with `--agent`, then run `apply --yes` again |
| `state: "drift"` | You, or another tool, edited a file the installer wrote. It is left alone on every later run | Nothing to fix: this is by design. Run `status` to confirm it is the only thing reported |
| A manual step for `.vscode/mcp.json` | The file uses JSONC (comments or trailing commas). Rewriting it would lose your notes, so it is never touched | Add the printed snippet yourself, under the `servers` key |
| A manual step for `[agents]` in `.codex/config.toml` | An `[agents]` table you wrote already exists. TOML forbids a duplicate table, and the installer never edits lines it did not write | Add `max_threads = 4` to your `[agents]` table by hand |
| `.codex/` reported read-only | Codex's default sandbox makes `.codex/` and `.agents/` read-only from inside a Codex session | Run the installer from a plain shell, not from inside Codex |
| A warning about `AGENTS.override.md` | A root `AGENTS.override.md` replaces `AGENTS.md` for Codex, so Codex will not see the router block | Decide which file Codex should read. If you keep the override, Codex works without the router block |
| A JSON array in your config now spans several lines | Rewriting a JSON config keeps indentation, line endings and key order, but not one-line array style. The value is identical | Nothing to fix |

## After install

| Symptom | What it means | What to do |
| --- | --- | --- |
| The skills or MCP servers do not appear | Coding agents read their configuration at startup | Restart the agent. Claude Code can also reload MCP servers with `/mcp` |
| An MCP server does not start | Usually a stale or unpublished package version, or a network or registry problem reaching npm | Run the server's `npx` command from your agent's MCP config directly to see the real error. If your registry needs auth, `npm i -D` the package first |
| The research hook does not run in Claude Code | Claude Code runs project hooks only in a trusted workspace | Trust the workspace. Until then the router block's own rule still applies |
| The research hook does not run in Codex | Codex asks each user to approve a hook once, and the project must be trusted | Run `/hooks` in Codex and approve it |
| An editor refuses to start, naming the lock | The editors run only in the folder that holds `.agents/sw-agentic-harness.lock`, the project root | Start your coding agent in the project root, or pass `--root <project>` |
| `--editor` stops with one line | The editor skill is missing, usually because the install did not finish for that agent | Re-run `install`, then restart the agent |
| A conflict on `sw-specs-editor/SKILL.md` or `sw-tender-discovery-tool/SKILL.md` | An editor skill installed by an older `sw-setup`, from the editor's own package | Remove the old install first, see [Update](update.md#upgrading-from-older-versions) |
| `service "web" is not running` | `shopware-cli project console` proxies into the dev environment's `web` container | Start it with `shopware-cli project dev` |
| You still get an old version | `npx` reused a cached copy because the command had no `@latest` | Run the command again with `@latest` |

## Uninstall problems

| Symptom | What it means | What to do |
| --- | --- | --- |
| A "Nothing to remove" line, and nothing removed | There is no lock file, so `uninstall` cannot know what it wrote | Check `--root` and `--scope`. If the lock is really gone, remove the files by hand (see [Uninstallation](uninstallation.md#upgrading-from-older-versions)) |
| `unknown option --agent` | Since 0.1.17, `uninstall` always covers every agent | Run it without `--agent` |
| Items listed under **Kept** | Symlinks, files that were there before install, or configs that are no longer valid JSON are never touched | Remove or fix them by hand if you want them gone |
| `.claude/`, `.codex/` or `.agents/` still exist | Top-level agent folders are never removed; `.agents/` only when the install created it and it is empty | Delete them by hand if they are empty and you do not use that agent |
| The run stopped with an error | The lock now keeps only what failed | Fix the reported cause and run `uninstall --yes` again: it resumes |

## Still stuck

Open an issue on
[GitHub](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/issues) with
the output of `status --json`. For a security problem, follow
[SECURITY.md](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/blob/master/sw-agentic-harness/SECURITY.md)
instead of opening a public issue.
