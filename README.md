# SW AI SDK suite

Agentic tooling for Shopware 6 projects: an installable harness of `sw-*` skills and sub-agents, a knowledge base served over MCP, and two local editors. This repository is where all four units are developed, tested and released.

## Units

| Folder | npm package | Tag prefix | What it is |
| --- | --- | --- | --- |
| `sw-ecosystem-agentic-harness/` | `@execuro-sw-ecosystem/sw-ecosystem-agentic-harness` | `harness-v` | `sw-*` skills and agents, host adapters, installer CLI |
| `sw-dev-kb-factory/` | `@execuro-sw-ecosystem/sw-dev-knowledge-base-mcp` | `kb-v` | Shopware knowledge base: ingest pipeline, wiki, MCP server |
| `sw-specs-editor/` | `@execuro-sw-ecosystem/sw-specs-editor` | `specs-editor-v` | Browser editor for PRDs and specs |
| `sw-tender-discovery-tool/` | `@execuro-sw-ecosystem/sw-tender-discovery-tool` | `tender-tool-v` | Tender intake, analysis and export editor |

Each unit has its own `package.json`, `CHANGELOG.md`, `LICENSE`, tests and version. Details are in the unit's `README.md`.

## Quick start

```sh
git clone <this repository> && cd <folder>
scripts/init-shopware-project.sh
```

The script installs a Shopware project into `shopware-project/` (ignored by git, its own git repository) and installs the SDK from this tree into it. Run Shopware work from a session started in `shopware-project/`.

## Which place for which work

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
- `specs/` — the public harness decision log. `docs/` — SDK guides.

## Hosts

The shipped units and the installed Shopware project work with Claude Code, Codex, Cursor and GitHub Copilot; see `docs/coding-agent-compatibility-guide.md`. The root tooling in `.claude/` is for Claude Code only.

## License

MIT, see `LICENSE`.
