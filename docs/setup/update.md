---
title: Update
parent: Install & maintain
nav_order: 2
description: Keep every component of the Shopware AI SDK current.
---

# Update
{: .no_toc }

All four components update together, with the harness.
{: .fs-6 .fw-300 }

| What | How it updates |
| --- | --- |
| [Agentic Harness](../components/agentic-harness.md) with the [Specs Editor](../components/specs-editor.md) and the [Tender Discovery Tool](../components/tender-discovery-tool.md): skills, sub-agents, permission rules, MCP registrations | Re-run `install` at `@latest`, then commit the result |
| [Dev Knowledgebase](../components/knowledge-base.md) and `playwright`, the MCP servers | With the harness. They are registered at an exact version, and a harness update writes the new one |

## Update the Agentic Harness

```bash
npx -y @shopware-ag/sw-agentic-harness@latest install
```

Re-running `install` is safe at any time:

- it rewrites only the files it owns;
- it leaves anything you edited alone and reports it as drift;
- it records the new version in the lock, `.agents/sw-agentic-harness.lock`;
- it prints one line when there is nothing to change.

It reuses the target agents recorded in the lock, so no `--agent` is needed.
Restart your coding agent afterwards: every agent reads its configuration at
startup.

The skills run the harness at the exact version that installed them, so an
update is a deliberate change to the project: commit the updated files and the
lock, and every developer gets the same version.

{: .warning }
Keep `@latest`. Without it, `npx` can reuse a copy already in its cache or in
the project's `node_modules`, and you would silently keep running the version
you first installed.

### Look before you update

```bash
npx -y @shopware-ag/sw-agentic-harness@latest status
npx -y @shopware-ag/sw-agentic-harness@latest plan
```

`status` reports the installed version, any drift and each agent's
`skills_dir`. `plan` prints the exact diff the update would apply. Neither
writes anything.

### Let `sw-setup` check for you

The `sw-setup` readiness table has a **Package updates** row. It compares the
installed Agentic Harness version with the newest one on npm and, if you answer yes,
runs the update together with the rest of the environment. Being out of date
never blocks readiness, and with no network the row just says it could not
check. The editors have no row of their own: their version is the harness
version.

### Claude Code plugin

If Claude Code takes the harness from the plugin, update the plugin, then
re-run the project step so the configuration matches:

```bash
claude plugin update sw@shopwareopenfoundations-sw-ecosystem
npx -y @shopware-ag/sw-agentic-harness@latest apply --yes --config-only --agent claude-code
```

The lock records the expected version, and `sw-setup` reports a plugin that
differs.

## Update the editors

Nothing extra to run. The Specs Editor and the Tender Discovery Tool ship
inside the harness package: updating the harness writes the new version into
their skills.

## Update the MCP servers

Nothing extra to run. `ShopwareDevKnowledgeBase` and `playwright` are
registered at an exact version. Updating the harness writes the versions its
release ships with into every agent's MCP config; restart your coding agent to
start them.

## Upgrading from older versions

The [changelog](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/blob/master/sw-agentic-harness/CHANGELOG.md)
records every change. Notes that affect an existing install:

- **From the harness's earlier npm package.** Before
  `@shopware-ag/sw-agentic-harness`, the harness was published under another
  name, the two editors were separate packages, and the lock lived in
  `var/sw-ai-sdk/harness.lock.json`, which this package does not read. Remove
  the old install first with the old package's own `uninstall --yes`: its name
  is in the `npx` calls of the installed `sw-setup` skill
  (`.claude/skills/sw-setup/SKILL.md` or `.agents/skills/sw-setup/SKILL.md`).
  Then install this package:

  ```bash
  npx -y @shopware-ag/sw-agentic-harness@latest install
  ```

  The old `uninstall` also removes the editor skills that the old `sw-setup`
  installed, which the new install would otherwise report as conflicts. Your
  `specs/`, `docs/project-wiki/` and `tests/acceptance/` stay.
- **Router block.** A block written by an earlier release is upgraded in place.
- **0.1.17.** `uninstall` no longer accepts `--agent`. See
  [Uninstallation](uninstallation.md#upgrading-from-older-versions).
