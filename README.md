# SW AI SDK suite

Agentic tooling for Shopware 6 projects: an installable harness of `sw-*` skills and sub-agents, a knowledge base served over MCP, and two local editors that ship inside the harness. This repository is where both units are developed, tested and released.

## Units

| Folder | npm package | Tag prefix | What it is |
| --- | --- | --- | --- |
| `sw-agentic-harness/` | `@shopware-ag/sw-agentic-harness` | `harness-v` | `sw-*` skills and agents, host adapters, installer CLI; carries the two editors below as command groups |
| `sw-agentic-harness/sw-specs-editor/` | inside the harness package | — | Browser editor for PRDs and specs; `sw-agentic-harness sw-specs-editor <command>` |
| `sw-agentic-harness/sw-tender-discovery-tool/` | inside the harness package | — | Tender intake, analysis and export editor; `sw-agentic-harness sw-tender-discovery-tool <command>` |
| `sw-dev-kb-factory/` | `@shopware-ag/sw-dev-knowledge-base-mcp` | `kb-v` | Shopware knowledge base: ingest pipeline, wiki, MCP server |

The two units at the root each have their own `package.json`, `CHANGELOG.md`, `LICENSE`, tests and version. The editors have no package of their own: one harness version, one release, one `npm test` that runs all three suites. Details are in each folder's `README.md`.

## Quick start

```sh
git clone <this repository> && cd <folder>
scripts/init-shopware-project.sh
```

The script installs a Shopware project into `shopware-project/` (ignored by git, its own git repository) and installs the SDK from this tree into it. Run Shopware work from a session started in `shopware-project/`.

## Which place for which work

The checkout root is the AH development root: start every harness, KB-factory and `ah-*` session here.

| Work | Session root | SDK comes from |
| --- | --- | --- |
| Changing a unit, releasing | repository root | — |
| Writing a harness PRD | repository root, `specs/` | — |
| Producing and verifying a knowledge base | repository root | the tree |
| Checking an unreleased change in Shopware | `shopware-project/`, recreated freely | the tree, via `ah-rewire` |
| A test feature worth keeping | `shopware-project/` with its own git repository, or a private Shopware project with `ah-rewire` pointed at it | the tree, via `ah-rewire` |
| Harness tests that need a project | `shopware-project/`; the scripts live in `tests/harness/` | the tree, via `ah-rewire` |
| Checks that need no project (unit tests, consistency, lint, pack) | repository root | — |
| Project work, checking what consumers get | any Shopware project | npm, via the installer |

## Layout

- `.claude/` — root tooling for Claude Code: `ah-*` and `kb-factory-*` skills and agents, `kb-verify-*` hooks.
- `.mcp.json` — the knowledge-base server on this tree's bundle (`sw-dev-kb-factory/dist/server.js`, build it first with `npm run build` in the unit).
- `fixtures/shopware-project/` — test inputs, copied into a new project by the init script.
- `tests/harness/` — agent-session tests of the harness as a whole; run by hand.
- `specs/`: the public harness decision log.
- `docs/`: the SDK guides, a Jekyll site published by GitHub Pages; see `docs/README.md`.

## Install into a Shopware project

From the project root, for Claude Code, Codex, GitHub Copilot and Cursor:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest install
```

For Claude Code, the harness also comes as the plugin `sw` from the marketplace `shopwareopenfoundations-sw-ecosystem`:

```text
/plugin marketplace add ShopwareOpenFoundations/sw-ai-sdk-suite
/plugin install sw@shopwareopenfoundations-sw-ecosystem
```

The plugin needs a one-time project step for the MCP servers, permission rules and router block. See `docs/setup/installation.md` and `sw-agentic-harness/README.md`, section Distribution.

## What if you already have a Agentic Harness setup on your project?

The Shopware AI SDK is added to the AI setup and the Shopware project a team already has. It does not replace them.

- **Your coding agent, your model.** It works with Claude Code, Codex, GitHub Copilot and Cursor. It brings no model, account or telemetry.
- **Plain files in your repository.** Skills, sub-agents, MCP servers and permission rules go into each agent's own folders. You commit them with the lock file, and one install serves the whole team.
- **Your configuration stays.** The installer never overwrites a file it did not install, never overwrites your edits and never loosens a permission rule. Its guidance goes into a managed block in your existing `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md`.
- **Shopware knowledge is one more MCP server.** It runs locally, offline and read-only. Your project's own knowledge stays in `docs/project-wiki/`.
- **One version per project, removable in one command.** `uninstall --yes` leaves your specs, wiki, tests and code in place.

Note: The Agentic Harness is a boilerplate. Solution partners are expected to change it and to use its building blocks in their own setups. For example, the Dev Knowledgebase runs as a stand-alone MCP server in any MCP client. See `docs/get-started/existing-setups.md`.

## Hosts

The shipped units and the installed Shopware project work with Claude Code, Codex, Cursor and GitHub Copilot. The root tooling in `.claude/` is for Claude Code only.

## License

MIT, see `LICENSE`.
