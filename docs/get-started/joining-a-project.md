---
title: Joining a project
parent: Get started
nav_order: 3
description: What to do when you clone a Shopware project where a colleague already set up the SDK.
---

# Joining a project
{: .no_toc }

A colleague already set up the SDK and you just cloned the project. Here is
what is shared through git, what is yours to set up, and the three steps to get
going.
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## What comes with the repository, and what does not

| Comes with git | Stays on each developer's machine |
| --- | --- |
| The skills and sub-agents (`.claude/`, `.agents/`, `.codex/`, `.github/`) | `tests/acceptance/.env`, with the test credentials |
| The installer's lock, `.agents/sw-agentic-harness.lock`, with the target agents | Playwright browsers, Node, `shopware-cli`, Docker |
| The router block in `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md` | Tool state in `var/.sw-agentic-harness/`: editor sessions, the tender partner profile, exported workbooks |
| The MCP and permission configuration | Trust and hook approvals in your coding agent |
| The documents in `specs/`, the wiki in `docs/project-wiki/` and the acceptance-test project in `tests/acceptance/` | |

The installed files and the lock are meant to be committed together: they hold
no machine path, timestamp or platform, so the same files work on every
machine.

## Get going in three steps

### 1. Check the install, nothing to run

```bash
npx -y @shopware-ag/sw-agentic-harness@latest status
```

The SDK is already installed in your clone. `status` is read-only: it reports
the target agents from the lock, the installed version and any drift.

Do you use a coding agent the project does not target yet? Set the full list,
install, and commit the result, because the target agents are shared by the
whole team:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest agents --agent claude-code --agent codex
npx -y @shopware-ag/sw-agentic-harness@latest apply --yes
```

### 2. Restart and approve

- Restart your coding agent so it reads the new configuration.
- **Claude Code** runs the project hook only in a trusted workspace: trust it
  when asked.
- **Codex** loads the project's `.codex/` configuration and hooks only for a
  trusted project: open it once in Codex and accept the trust prompt. Then
  approve the hook once with `/hooks`.

### 3. Run `sw-setup`

```text
/sw-setup
```

It checks the parts that live on your machine: Node, `shopware-cli`, the
Playwright browsers, `tests/acceptance/.env` and, for Codex, whether the
project is trusted. It asks
once, fixes what it can and asks you for the test credentials. Host tools such
as Node or Docker are reported with install advice, never installed.

## Then

- See where every feature stands: `sw-feature-status`.
- Continue a feature a colleague started: pass its existing file, for example
  `/sw-design-solution specs/SHOP-412-delivery-date-spec.md`. The skill continues
  from where the document is.
- New to the workflow? Start with [Your first feature](your-first-feature.md).

## Two people, one feature

The documents in `specs/` are plain files: two people editing the same PRD or
spec at the same time get an ordinary git merge conflict. Agree who owns each
document while it is being designed.

Feature IDs come from your ticket keys, so they do not collide. Without
tickets, the skills use the next free number, and two people working in
parallel can pick the same one: rename one of the files by hand.
