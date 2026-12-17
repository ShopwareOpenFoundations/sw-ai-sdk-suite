---
title: Agentic Harness
parent: Components
nav_order: 1
description: The sw-* skills and sub-agents, and the installer that writes them into your coding agents.
---

# Agentic Harness
{: .no_toc }

The `sw-*` skills and sub-agents, and the installer that writes them into your
coding agents. It is the entry point of the SDK.
{: .fs-6 .fw-300 }

- npm: `@shopware-ag/sw-agentic-harness`
- Claude Code plugin: `sw@shopware-ai-coding-tools`
- Source: [`sw-agentic-harness/`](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/tree/master/sw-agentic-harness) in the SDK suite

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## What it ships

| Component | Contents |
| --- | --- |
| Skills | 11 `sw-*` skills, plus the skills of the two editors, see below |
| Sub-agents | 8 `sw-*` sub-agents, see below |
| Codex adapters | The eight sub-agents as Codex TOML roles, written into `.codex/agents/` |
| Copilot adapters | The same eight as `.agent.md`, with Claude tool names mapped to Copilot's |
| Project files | The router block for agent entry files, the research sub-agent hook, the Cursor rule, permission rules and MCP server registrations |
| Editors | The [Specs Editor](specs-editor.md) and the [Tender Discovery Tool](tender-discovery-tool.md), as command groups of the CLI |
| Installer | The `sw-agentic-harness` CLI |

For Claude Code it also comes as a marketplace plugin, `sw`, from the
marketplace `shopware-ai-coding-tools` (`shopwareLabs/ai-coding-tools`). The plugin carries the skills, the sub-agents and the
research hook. The rest of the configuration (MCP servers, permission rules,
entry files) has no plugin vehicle, so the installer writes it in both cases.
See [Claude Code: the marketplace plugin](../setup/installation.md#claude-code-the-marketplace-plugin).

## Skills

| Skill | What it does |
| --- | --- |
| `sw-setup` | Prints one readiness table for the development and test environment and, after one yes, fixes what is missing |
| `sw-discover-tender` | Turns a client RFI, RFP or RFQ into confirmed Shopware scope in one working document |
| `sw-design-requirements` | Turns a briefing into a lean, business-only PRD, asking about the gaps that change the requirements |
| `sw-design-solution` | Turns a PRD into a technical spec with an implementation plan and test coverage for every acceptance criterion |
| `sw-implement-feature` | Implements a spec test first, one acceptance criterion at a time, until every relevant test passes |
| `sw-verify-feature` | Runs the three verifiers below in parallel and merges their verdicts into one per-AC report |
| `sw-verify-feature-ac-tests` | Checks that every acceptance criterion has tests that exist, pass and test what they claim |
| `sw-verify-feature-architecture` | Checks the implementation against the spec's decisions and Shopware's conventions |
| `sw-verify-feature-code-quality` | Runs the applicable static analysis and checks the touched files against the guidelines |
| `sw-document-feature` | Documents a built feature into the project wiki under `docs/project-wiki/` |
| `sw-feature-status` | Shows where every feature stands across requirements, solution and implementation. Read-only |
| `sw-specs-editor` | Runs the [Specs Editor](specs-editor.md) behind `--editor` on the two design skills |
| `sw-tender-discovery-tool` | Runs the [Tender Discovery Tool](tender-discovery-tool.md) behind `--editor` and the `.xlsx` import on `sw-discover-tender` |

## Sub-agents

| Sub-agent | Role |
| --- | --- |
| `sw-product-manager` | Shopware product manager: stock capabilities, edition tiers and implementation complexity, checked against the documentation |
| `sw-shopware-architect` | Architecture decisions and design reviews: plugin or app, extension points, DAL modelling, caching, upgrade risk |
| `sw-storefront-developer` | Storefront work: Twig templates, theme and SCSS, storefront controllers and JS plugins |
| `sw-php-backend-developer` | PHP backend: DAL entities and migrations, Store and Admin API routes, services, subscribers, flows |
| `sw-admin-frontend-developer` | Administration (Vue): modules, components, ACL, snippets, with unit tests |
| `sw-qa-engineer` | Tests: PHPUnit, API functional tests, Jest specs, Playwright end-to-end specs |
| `sw-tender-editor` | Sorts the requirement rows of a client tender into the Tender Discovery Tool's tabs |
| `sw-editor-batch` | Runs one batch of notes sent from a Specs Editor page through the matching design skill |

## How the agents work once configured

- **Locate before writing.** No Twig `{% raw %}{% block %}{% endraw %}` is
  written until the template path is confirmed on disk, the block name is
  confirmed in that file, and every other bundle providing the same path is
  listed.
- **Lint, build, render as a gate.** `lint:twig` after every Twig edit,
  `shopware-cli extension validate` after SCSS or JS, then the build, then a
  render assertion. A `sw_extends` with a wrong path is a silent no-op, and only
  the render assertion catches it.
- **No direct `php`, `bin/console`, webpack or vite.** Every call goes through
  `shopware-cli`, which knows which bundler applies to the installed version.
- **Look it up, do not guess.** A router block in each agent's entry file, and
  a hook for research sub-agents, send questions about stock Shopware behaviour
  to the [Dev Knowledgebase](knowledge-base.md) and questions about your
  features to the project wiki.

## The installer

The CLI writes the skills, sub-agents and configuration into Claude Code,
Codex, GitHub Copilot and Cursor, records what it wrote in one committed lock
file, `.agents/sw-agentic-harness.lock`, and never overwrites a file it did not
install or a file you edited.

| Command | What it does |
| --- | --- |
| `install` | Installs into the resolved coding agents |
| `agents` | Shows, or sets in the lock, the coding agents this project targets |
| `status` | Read-only report of what is installed and what drifted |
| `plan` | The exact diff, writes nothing |
| `apply --yes` | Performs the diff; the scriptable name of `install` |
| `uninstall --yes` | Removes the harness, its tool state and temp files, for every agent at once |
| `guide` | The install protocol that skills follow |

Every command, flag and file is described in
[Installation & setup](../setup/installation.md).
