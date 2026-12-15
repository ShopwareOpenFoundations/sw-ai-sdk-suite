---
title: Quick start
parent: Get started
nav_order: 1
description: Install the Shopware AI SDK into a Shopware 6 project in one command and check that it works.
---

# Quick start
{: .no_toc }

Install the Shopware AI SDK into a Shopware 6 project, restart your coding
agent and let `sw-setup` finish the environment. About five minutes.
{: .fs-6 .fw-300 }

## Before you start

- A Shopware 6 project checked out locally.
- Node 20.15 or later (`node -v`).
- At least one coding agent: Claude Code, OpenAI Codex, GitHub Copilot or
  Cursor.

The full list, with `shopware-cli` and the dev environment, is in
[Installation & setup](../setup/installation.md#prerequisites).

## 1. Install

The installer of the [Agentic Harness](../components/agentic-harness.md) sets up
the whole SDK. From the root of your Shopware project:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest install
```

With a terminal attached, the installer asks which coding agents to install
into. To choose up front, name them with `--agent` (repeatable):

```bash
npx -y @shopware-ag/sw-agentic-harness@latest install --agent claude-code
```

A successful run prints a short summary, grouped by coding agent:

```text
✓ Installed the Shopware agentic harness.

  Claude Code
    added 13 skills: sw-design-requirements, sw-design-solution, sw-discover-tender, ... and 7 more
    added 8 sub-agents: sw-admin-frontend-developer, sw-editor-batch, ... and 2 more
    added .mcp.json, .claude/settings.json, .claude/hooks/sw-knowledge-routing.mjs
  Project files
    added AGENTS.md

  → Restart Claude Code, or run `/mcp` in the running session
```

The 13 skills are the 11 `sw-*` workflow skills and the two editors, the
[Specs Editor](../components/specs-editor.md) and the
[Tender Discovery Tool](../components/tender-discovery-tool.md). The installer
records what it wrote in `.agents/sw-agentic-harness.lock`. Commit it with the
installed files: your colleagues then get the same setup from git.

{: .tip }
Want to look first? `status` is read-only and `plan` prints the exact diff.
Neither writes anything. Replace `install` with either one in the command above.

{: .note }
Claude Code only? You can take the skills and sub-agents from the marketplace
plugin instead: `/plugin marketplace add ShopwareOpenFoundations/sw-ai-sdk-suite`,
then `/plugin install sw@shopwareopenfoundations-sw-ecosystem`. It needs one project step for the MCP servers and
permission rules, see
[Claude Code: the marketplace plugin](../setup/installation.md#claude-code-the-marketplace-plugin).

## 2. Restart your coding agent

Every coding agent reads its configuration at startup. The last line of the
summary tells you which restart or reload each agent needs.

## 3. Run `sw-setup`

In your coding agent, start the `sw-setup` skill:

```text
/sw-setup
```

That is the Claude Code form. In Codex type `$sw-setup`; in GitHub Copilot or
Cursor ask for the `sw-setup` skill by name. The examples in this
documentation use the Claude Code form
([how to start a skill](your-first-feature.md#how-to-start-a-skill)).

The installer only writes the Agentic Harness files and registers the
[Dev Knowledgebase](../components/knowledge-base.md). `sw-setup` checks everything else
the skills need (`vendor/`, Node, `shopware-cli`, the knowledge-base MCP, the
acceptance-test project and its Playwright browsers, per-plugin test
scaffolding and the project wiki) and prints one
readiness table, one ticked or unticked line per check.

When rows are missing it asks one yes or no question and fixes them. It is done
when every row is ticked.

## 4. Check it worked

```bash
npx -y @shopware-ag/sw-agentic-harness@latest status
```

It reports the target agents, what is installed and anything that drifted.
Running `install` a second time is the other check: it must print a single
"already up to date" line and change nothing.

## Next steps

- Build your first feature, from a short briefing to tested code:
  [Your first feature](your-first-feature.md).
- Working with colleagues? Each of them follows
  [Joining a project](joining-a-project.md).
- Every command, flag and file the installer writes is in
  [Installer CLI](../reference/installer.md).
- Remove everything again with one command: see
  [Uninstallation](../setup/uninstallation.md).
