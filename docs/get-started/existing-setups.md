---
title: Your existing setup
parent: Get started
nav_order: 4
description: How the SDK fits into an AI setup and a Shopware project you already have, and how to adapt it as a boilerplate.
---

# Your existing setup
{: .no_toc }

The SDK is added to the AI setup and the Shopware project you already have. It
does not replace them. It is also a boilerplate: change it, or take its building
blocks into your own setup.
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## In a nutshell

- **Your coding agent, your model.** The SDK works with Claude Code, OpenAI
  Codex, GitHub Copilot and Cursor. It brings no model, account or telemetry.
  Prompts and code go to your agent's provider under that provider's policy.
- **Plain files in your repository.** The installer writes skills, sub-agents,
  MCP servers and permission rules into each agent's own folders. You commit
  them with the lock, `.agents/sw-agentic-harness.lock`. One install then
  serves the whole team. See [What it writes](../setup/installation.md#what-it-writes).
- **Your configuration stays.** The installer never overwrites a file it did
  not install, never overwrites your edits and never removes or loosens a
  permission rule. Your own hooks keep running beside its hook.
- **Your instruction files stay.** Its guidance goes into a short managed block
  in the entry file your agent already reads: `AGENTS.md`, `CLAUDE.md` or
  `.github/copilot-instructions.md`. The rest of the file is untouched.
- **Shopware knowledge is one more MCP server.** The
  [Dev Knowledgebase](../components/knowledge-base.md) runs locally, offline
  and read-only, with no API key.
- **Your project knowledge stays in your repository.** Feature pages, ADRs and
  project coding rules live in `docs/project-wiki/`. The knowledge base serves
  them as its `project` layer.
- **One version per project.** Skills and MCP servers run at the exact version
  that installed them. Each client project moves only when you run `install`
  again.
- **Removable in one command.** `uninstall --yes` removes what the SDK added.
  Your specs, wiki, tests, plugin code and own content stay. See
  [Uninstallation](../setup/uninstallation.md).

## A boilerplate to adapt

The Agentic Harness is a boilerplate. We expect Solution partners to change it
to their own way of working, and to use its building blocks in their own
setups. Everything is published under the MIT licence.

| Building block | How to use it on its own or change it |
| --- | --- |
| [Dev Knowledgebase](../components/knowledge-base.md) | Register the MCP server in any stdio MCP client, without the rest of the SDK. Serve your own Markdown corpus with `--wiki-root`, and your project wiki with `--project-wiki`. See [Use it on its own](../components/knowledge-base.md#use-it-on-its-own) |
| `sw-*` skills and sub-agents | Plain Markdown files. Edit the installed copies, or fork the [SDK suite](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite) and ship your own |
| Router block and research hook | Short instructions that send agents to the knowledge base and the project wiki before they read code. Copy them into your own entry files and hooks |
| Permission rules | The deny list that keeps agents out of `vendor/` and compiled output. Put it into your own or your enterprise managed settings. See [MCP servers and permission rules](../reference/installer.md#mcp-servers-and-permission-rules) |
| Project wiki | Plain Markdown in `docs/project-wiki/`, readable by any agent or person, with or without the SDK |

{: .note }
An installed file you edit is reported as drift. Later updates skip it, so your
change stays, but that file no longer receives upstream changes. To keep
larger changes and still take updates, fork the repository and merge upstream
releases into your fork.
