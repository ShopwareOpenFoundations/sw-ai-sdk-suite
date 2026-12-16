---
title: Installation & setup
parent: Install & maintain
nav_order: 1
description: Prerequisites, the install command, choosing coding agents, and how sw-setup completes the environment.
---

# Installation & setup
{: .no_toc }

One installer sets up the whole SDK: the Agentic Harness installer, run with
`npx`. This page is the path, in the order you meet it. Every command, flag and
file is listed in [Installer CLI](../reference/installer.md).
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## Prerequisites

| Requirement | Why | Check |
| --- | --- | --- |
| Node 20.15 or later | The CLI, the MCP servers and the two editors run through `npx` | `node -v` |
| `shopware-cli` 0.16 or later | Every `bin/console` call and every build the agents run goes through it | `shopware-cli --version` |
| A running dev environment | `shopware-cli project console` proxies into the `web` container; without it you get `service "web" is not running` | `shopware-cli project dev` |
| A coding agent | Claude Code, OpenAI Codex, GitHub Copilot or Cursor | |

PHP on the host is **not** required. The agents never call `php` or
`bin/console` directly, and never call webpack or vite directly: the
storefront ships both bundler configs and only `shopware-cli` knows which one
applies to a given version.

Only the installer itself needs Node to start. `sw-setup` checks the rest after
install and tells you what is missing.

## How an install runs

![How the installer runs, from npx install to a ready environment](../assets/diagrams/install-flow.svg)

1. **Install** with one command. Optionally look first with `status` or `plan`.
2. The installer **resolves which coding agents** to write into.
3. It **writes** the skills, sub-agents, MCP servers, permission rules, the
   router block and the research hook for each of those agents.
4. It **records** what it wrote, and the target agents, in the lock file
   `.agents/sw-agentic-harness.lock`, so later runs can update or remove
   exactly that. You commit the lock with the installed files.
5. You **restart** the coding agent.
6. You run the **`sw-setup`** skill, which checks and completes the rest of the
   environment.

## Install

```bash
npx -y @shopware-ag/sw-agentic-harness@latest install
```

`install` is the same as `apply --yes`: typing the verb is the consent, so it
never asks "are you sure". It can still ask **which** coding agents to use.

Keep `@latest` in every command. Without it, `npx` can reuse a copy already in
its cache or in the project's `node_modules`, and you would silently keep
running the version you first installed.

### Choosing the coding agents

`install` and `apply` resolve the coding agents in this order, and stop at the
first that applies:

1. `--agent <a>`, if given. Repeat it to select several.
2. The target agents recorded in the lock (see below).
3. The agents the lock already records as installed, so a re-run needs no
   question.
4. With a terminal attached, an interactive picker. Enter takes the detected
   agents.
5. Otherwise it exits with code 2 and prints the four `install --agent <a>`
   commands. It never guesses and never hangs.

`<a>` is one of `claude-code`, `codex`, `copilot`, `cursor`.

{: .note }
Codex's question tool does not block outside Plan mode, and CI has no
terminal. Anything that runs the installer without a person at a terminal
must pass `--agent`.

**Target agents.** The first `install` with `--agent`, or with the picker,
records its choice as `targets` in the lock. The lock is committed, so a fresh
clone installs for the same agents without asking. You can also set them
directly; this writes nothing else:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest agents --agent claude-code --agent codex
```

Once set, `status` judges only those agents (the others report
`not-targeted`) and `apply --yes` runs without `--agent`. Marker folders such
as a bare `.vscode/` only produce `candidates`; they never make an agent a
target. Changing the target agents changes the committed lock, so it applies
to every developer of the project.

## Claude Code: the marketplace plugin

For Claude Code, the skills and sub-agents also come as a plugin, `sw`, from
the marketplace `shopwareopenfoundations-sw-ecosystem`. In Claude Code:

```text
/plugin marketplace add ShopwareOpenFoundations/sw-ai-sdk-suite
/plugin install sw@shopwareopenfoundations-sw-ecosystem
```

To turn it on for the whole team, install it at project scope from a shell.
That writes the entry into the committed `.claude/settings.json`; each
colleague still installs the plugin once per clone.

```bash
claude plugin install sw@shopwareopenfoundations-sw-ecosystem --scope project
```

The plugin carries the skills, the sub-agents and the research hook. It cannot
ship settings, permission rules, MCP servers or entry files, so run the project
step once per Shopware project and commit the result:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest apply --yes --config-only --agent claude-code
```

It writes the lock, the MCP servers, the permission rules, the sandbox setting
and the router block, and no skills, sub-agents or hook script. Until it has
run, the skills stop with one message that names `sw-setup`, and `sw-setup`
offers the step.

- **Skill names.** From the plugin, skills read `/sw:sw-<skill>` and sub-agents
  `sw:sw-<agent>`. The bare `/sw-<skill>` also works unless another command uses
  the name.
- **One mode per agent.** In one project Claude Code gets the harness from the
  installer copy or from the plugin, never both. Codex, Copilot and Cursor
  always use the installer.
- **Switching.** `apply --yes --config-only --switch --agent claude-code` moves
  an installer setup to the plugin and removes the copies nobody edited.
  `apply --yes --switch --agent claude-code` moves back.
- **Which one.** With several client projects, prefer the installer: each
  repository pins its own harness version. With one project, either works.

## What it writes

![What the installer writes into the repository, per coding agent](../assets/diagrams/what-it-writes.svg)

| Coding agent | Skills | Sub-agents | MCP servers | Settings |
| --- | --- | --- | --- | --- |
| Claude Code | `.claude/skills/` | `.claude/agents/` | `.mcp.json` | `.claude/settings.json` |
| Codex | `.agents/skills/` | `.codex/agents/*.toml` | `.codex/config.toml` | `.codex/config.toml` |
| GitHub Copilot | `.github/skills/` | `.github/agents/*.agent.md` | `.mcp.json`, `.vscode/mcp.json` | |
| Cursor | reads Claude Code's | reads Claude Code's | `.cursor/mcp.json` | |

Each agent's entry file also gets a short managed block, and Claude Code and
Codex get a research sub-agent hook: both tell the agents to look things up in
the knowledge base and the project wiki instead of guessing.

The skills include the two editors, `sw-specs-editor` and
`sw-tender-discovery-tool`. Their code ships in the same package, so there is
nothing else to install for them.

Commit what the installer wrote, the lock `.agents/sw-agentic-harness.lock`
included: one install then serves every developer of the project. The lock
holds no timestamp, platform or absolute path, so two installs of the same
version give identical files.

The router block, the research hook, the MCP servers, the permission rules,
the lock file and what the installer never does are described in
[Installer CLI](../reference/installer.md#what-the-installer-writes).

## Restart your coding agent

Every coding agent reads its configuration at startup. The summary's last lines
name the restart or reload each agent needs, for example "Restart Claude Code,
or run `/mcp` in the running session".

## Set up the environment with `sw-setup`

The installer only writes the Agentic Harness files and registers the MCP
servers. The `sw-setup` skill checks and
completes everything else the skills need. Run it in your coding agent after
the restart.

It prints one checklist, one line per check:

| Check | What it looks at |
| --- | --- |
| `vendor/` | Composer dependencies, including `vendor/bin/phpunit` |
| Node | Version 20 or later; a warning below 20.15, which the editors need |
| `shopware-cli` | Installed, version 0.16 or later |
| KB MCP | The knowledge-base server answers |
| Acceptance-test project | `tests/acceptance/` exists |
| Playwright browsers | Installed |
| ATS env | `tests/acceptance/.env` exists |
| Plugin tests | One line per plugin under `custom/plugins/` |
| Project wiki | `docs/project-wiki/` exists |
| `.gitignore` | The three lines for the acceptance-test project's dependencies, `.env` and test output |
| Package updates (optional) | Whether the installed Agentic Harness, and with it the two editors, is the newest on npm |
| Target agents, entry files, routing, installer config | The installer's own `status` |
| Codex trust | Whether Codex trusts the project, which it needs to load the project's `.codex/` configuration and hooks |

It is read-only until you answer. When rows are missing it lists the steps
and asks **one** yes or no question. On yes it runs the environment fixes in
order, then the installer's `apply --yes` for the configuration, and prints the
table again. It is done when every row is ticked.

- Everything it installs stays under the project directory.
- Host tools that cannot live in the project (Node, `shopware-cli`, Docker) are
  reported with install advice only, never installed.
- It never starts your dev stack. A fix that needs a container stops and says
  so if the container is not running.

### The editors

There is no separate step for them. The **Specs Editor** backs the `--editor`
flag on `sw-design-requirements` and `sw-design-solution`; the **Tender
Discovery Tool** backs the `--editor` flag and the `.xlsx` import on
`sw-discover-tender`. Both are installed with the harness and always run the
version that installed them.

## Verify the installation

```bash
# 1. the install is complete and has not drifted
npx -y @shopware-ag/sw-agentic-harness@latest status

# 2. the toolchain the agents call exists
shopware-cli project console --help
shopware-cli project storefront-build --help
shopware-cli extension validate --help
```

3. Check that the deny rules are live: ask the agent to edit any file under
   `vendor/shopware/storefront/Resources/views/` and confirm it is blocked.

`status --json` reports `state: "ok"` when every agent is installed and nothing
has drifted. A second `apply --yes` must report everything as `unchanged`.

Then run one real task: ask `sw-storefront-developer` for a trivial storefront
change, such as a `data-testid` on the header logo block. A correct report
contains the template path and block name it located, a `lint:twig` result and
a Playwright assertion that the attribute appears in the rendered HTML. If any
of the three is missing, the configuration is incomplete.

## Install for your user instead of the project

`install`, `apply` and `plan` do not accept `--scope user`. For Claude Code,
install the plugin at user scope instead (`/plugin install sw@shopwareopenfoundations-sw-ecosystem`); it still
needs the project step above in each Shopware project. Codex, Copilot and
Cursor install per project. `uninstall --scope user` removes a user-level
install made by an earlier release.
