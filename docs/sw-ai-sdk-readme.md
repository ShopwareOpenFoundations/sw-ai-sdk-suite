# Shopware AI SDK — installation and configuration

The `sw-*` agents and skills in this repo are written to be packaged as a Claude Code plugin and
installed into other Shopware 6 projects. This document covers what a consuming repo has to install
and — more importantly — what it has to configure **by hand**, because a plugin cannot ship it.

## 1. What the plugin ships

Installed automatically once the plugin is added:

| Component | Ships as | Contents |
| --- | --- | --- |
| Agents | `agents/` | `sw-storefront-developer`, `sw-php-backend-developer`, `sw-admin-frontend-developer`, `sw-qa-engineer`, `sw-shopware-architect`, `sw-product-manager` |
| Skills | `skills/` | the `sw-design-*`, `sw-implement-feature`, `sw-verify-feature*`, `sw-document-feature`, `sw-discover-tender` family |
| MCP servers | `.mcp.json` | `playwright`, `ShopwareDevKnowledgeBase` |

Not shipped by the plugin, and therefore listed in section 3.1: **permission rules**. A plugin's own
`settings.json` supports only the `agent` and `subagentStatusLine` keys — `permissions.allow` /
`deny` / `ask` are ignored there. They belong in the consuming repo's `.claude/settings.json` (or in
enterprise managed settings).

## 2. Prerequisites

| Requirement | Why | Check |
| --- | --- | --- |
| `shopware-cli` ≥ 0.16 | Every `bin/console` call and every build the agents run goes through it | `shopware-cli --version` |
| A running dev environment | `shopware-cli project console` proxies into the `web` container; without it you get `service "web" is not running` | `shopware-cli project dev` |
| Node (for MCP) | `playwright` MCP via `npx`, `ShopwareDevKnowledgeBase` via `node` | `node -v` |

PHP on the host is **not** required. The agents never call `php` or `bin/console` directly, and never
call webpack or vite directly — the storefront ships both bundler configs and only the CLI knows which
one applies to a given version.

## 3. Configuration

### 3.1 Required — `.claude/settings.json`

Add this to the consuming repo's `.claude/settings.json` and commit it. This is the one piece the
plugin cannot install for you, and the storefront agent's safety model depends on it: prose rules in
an agent file are advisory, permission rules are enforced by the client regardless of what the model
decides to do.

```json
{
  "enabledMcpjsonServers": ["playwright", "ShopwareDevKnowledgeBase"],
  "permissions": {
    "deny": [
      "Edit(vendor/**)",
      "Edit(public/theme/**)",
      "Edit(public/bundles/**)",
      "Edit(custom/**/Resources/app/storefront/dist/**)",
      "Edit(custom/**/Resources/public/**)",
      "Bash(shopware-cli project ci*)"
    ]
  }
}
```

Do not add matching `Write(...)` entries. File-permission checks match on `Edit(path)` rules only, and
an `Edit(...)` rule already covers every file-editing tool — `Write`, `Edit`, `MultiEdit`,
`NotebookEdit`. A `Write(path)` deny rule is inert and Claude Code warns about it on every start.

Why each group:

- **`vendor/**`** — an agent finds the "real" block fastest in core and can patch it there. Core edits
  are silently lost on the next `composer update` and break every other extension. The correct move is
  always `sw_extends` from `custom/plugins/<Name>/src/Resources/views/...`.
- **`public/theme/**`, `public/bundles/**`, `**/dist/**`, `**/Resources/public/**`** — compiled output.
  Editing it looks like it works and is overwritten by the next `theme:compile` or asset build.
- **`Bash(shopware-cli project ci*)`** — `project ci` is a CI build step; run against a working tree it
  deletes source files.

If your team uses enterprise managed settings, put the same `deny` array there instead — it then
applies across every repo without per-repo commits.

### 3.2 Optional

- **`enabledMcpjsonServers`** — required for the agents' verification loop: `playwright` powers the
  render assertion the storefront agent must produce, and `ShopwareDevKnowledgeBase` answers "what is
  this extension point for". Without Playwright the agents can still lint and build, but they cannot
  close the gate and will report changes as unverified.

## 4. Verifying the installation

```bash
# 1. settings parse and the deny list is present
python3 -c "import json;print(len(json.load(open('.claude/settings.json'))['permissions']['deny']),'deny rules')"

# 2. the toolchain the agents call actually exists
shopware-cli project console --help
shopware-cli project storefront-build --help
shopware-cli extension validate --help

# 3. deny rules are live — ask the session to edit any file under
#    vendor/shopware/storefront/Resources/views/ and confirm the client blocks it
```

Then run one real task: ask `sw-storefront-developer` for a trivial storefront change (for example a
`data-testid` on the header logo block). A correct report contains the Locate proofs (template path,
block name and the file it was found in, other bundles providing that path), a `lint:twig` result, and
a Playwright assertion that the attribute appears in the rendered HTML. If any of the three is missing,
the configuration above is incomplete.

## 5. What the storefront agent will do differently once configured

Context for reviewers adopting this in another team — these are the behaviours the configuration above
switches on:

- **Locate before writing.** No `{% block %}` is written until the template path is confirmed on disk,
  the block name is confirmed *in that file* (block names are not unique across the storefront), every
  other bundle providing the same relative path is listed, and — when the dev env is up —
  `debug:twig` has printed the matched and overridden files.
- **Lint, build, render as a gate.** `shopware-cli project console lint:twig <file>` after every Twig
  edit; `shopware-cli extension validate --full --only eslint,stylelint` after SCSS/JS; then
  cache/theme/`storefront-build`; then a render assertion. A `sw_extends` with a wrong path or a
  non-existent block name is a **silent no-op** — only the render assertion catches it.
- **Correct inheritance model.** `@Storefront` < `@Plugins` < one active-theme slot, `theme.json`
  `views` reordering, the silent two-bundle conflict, and never targeting your own namespace.

## 6. Developing in this repository

This repository is also where the four SW AI SDK units are developed, as folders at the
repository root. The installed copies in `shopware-project/` — `.claude/skills/sw-*`, `.claude/agents/sw-*.md`,
the two editor skills and the `ShopwareDevKnowledgeBase` entry in `.mcp.json` — are refreshed from
those folders by the root-only `ah-rewire` skill, not from npm:

- it installs every unit through that unit's own installer, run from the checkout;
- it rewrites every `npx -y @execuro-sw-ecosystem/<package>@<version>` in the installed copies to
  `node <path to unit>/<cli>`, and points the knowledge-base MCP entry at the checkout's
  `dist/server.js`;
- it removes what the checkouts no longer ship — a renamed or dropped skill file, a stale KB entry
  in `.mcp.json`, the matching lock entries — and stops on any file in the `sw-*` tree it cannot
  account for until you confirm with `--force`;
- it ends with one table of the four units against `origin/master` and against what is installed.

Consequences: a source edit in a unit folder is live after one `ah-rewire` run and a session
restart; never edit the installed copies by hand (the next run reports them as drift); the published
installer and `sw-setup` report the rewritten copies and the MCP entry as drift here, by design.
`ah-rewire` also checks the checkouts' structure against its own `reference/wiring.json` and heals the
wiring when a unit's package name, CLI, skill set or MCP registration moves.
