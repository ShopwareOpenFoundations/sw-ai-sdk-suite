---
title: Security & data
parent: Reference
nav_order: 3
description: What the SDK runs on your machine, what it lets the agents do, and what goes over the network.
---

# Security & data
{: .no_toc }

What runs on your machine, what the agents are allowed to do, and what goes
over the network.
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## What runs on your machine

- **Only what you start.** The two packages have zero runtime dependencies and
  no install hooks: nothing runs when a package is downloaded, only the command
  you invoke.
- **The installer writes into the project.** It writes nothing under your home
  directory. The Claude Code plugin, if you use it, is stored by Claude Code.
- **It never overwrites what is not its own.** A file it did not write, or a
  file you edited, is reported and left alone. Permission rules are only ever
  added, never removed or loosened.
- **The hook is small and offline.** The research sub-agent hook is one Node
  script that prints the router text and exits. It imports nothing and opens no
  connection.

## What the agents may and may not do

The installer adds these deny rules to Claude Code and Codex:

| Denied | Why |
| --- | --- |
| Editing `vendor/**` | Core edits are lost on the next `composer update` and break other extensions |
| Editing `public/theme/**`, `public/bundles/**` | Compiled output, overwritten by the next build |
| Editing `custom/**/Resources/app/storefront/dist/**`, `custom/**/Resources/public/**` | Compiled plugin assets |
| Running `shopware-cli project ci` | A CI build step that deletes source files when run in a working tree |

It also allows `grep`, so searches do not need an approval each time, and lets
the sandbox bind to `127.0.0.1` for the two editors.

Everything else follows the permission settings of your coding agent. The
skills do not commit, push or open pull requests.

{: .tip }
Your team can enforce the same deny rules for every repository through
enterprise managed settings.

## What goes over the network

| What | When | Where to |
| --- | --- | --- |
| `npx` downloads the packages | On install, and when an agent first starts an MCP server or editor | The npm registry |
| The `sw-setup` update check | Each `sw-setup` run, with a 10-second timeout; no network means "could not check" | The npm registry |
| The Specs Editor's diagram canvas | When you open a diagram | A pinned CDN, for the Excalidraw bundle |

Nothing else:

- The **Dev Knowledgebase** ships its corpus inside the package. It needs no
  network at runtime, no API key and no index.
- The **editors** listen only on `127.0.0.1`. No telemetry, no self-update.
- The **installer** makes no network calls itself.

{: .note }
Your coding agent sends what it reads, your code and documents included, to
its own model provider, as it always does. The SDK does not change that and adds
no other destination.

## Credentials

- The end-to-end tests need the shop URL and an administrator login in
  `tests/acceptance/.env`. `sw-setup` asks you for them, never invents them and
  never prints them back. `sw-setup` adds the file to `.gitignore`.
- No package needs an API key.

## Reporting a vulnerability

Follow the
[security policy](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/blob/master/sw-agentic-harness/SECURITY.md).
Do not open a public issue.
