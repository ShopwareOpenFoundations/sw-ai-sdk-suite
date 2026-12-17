# Contributing

## Toolchain

Node >= 20.15, `git`. Zero runtime dependencies — keep it that way; a new
dependency here ships to every project that installs this package.

## Before you send a change

All of these must pass:

```bash
npm test                        # the harness suite, then the Specs Editor and Tender Discovery Tool suites
npm run gen:check                # generated adapters match their sources
node scripts/check-pack.mjs      # the tarball matches the files allow-list
```

If you edited an agent or a skill, regenerate the per-agent adapters first and
commit the result:

```bash
npm run gen
```

## Layout

```text
skills/ agents/        authored; the plugin itself
adapters/              generated per-host agent formats (codex, copilot)
hooks/                 generated hooks.json of the Claude Code plugin
assets/                the plugin icon
project/               what the installer writes into a project besides skills and agents
  entry/ hooks/ config/    see project/README.md
lib/                   installer CLI (lib/cli.mjs); no top-level bin/, claude.ai rejects it
sw-specs-editor/       the Specs Editor: its own bin/, lib/, page/, test/; command group of the CLI
sw-tender-discovery-tool/  the Tender Discovery Tool, same shape
third-party/           the one vendored copy of marked, served by both editors
scripts/ test/         generators, checks, tests
```

## Rules that bite

- **`adapters/codex/*.toml`, `adapters/copilot/*.agent.md`, `hooks/hooks.json`, `project/hooks/sw-knowledge-routing.mjs` and `project/entry/cursor/*.mdc` are generated** from
  `agents/*.md` and `project/entry/router.md` by `scripts/gen-codex-agents.mjs`,
  `scripts/gen-copilot-agents.mjs` and `scripts/gen-routing.mjs`. Never hand-edit them — run `npm run gen`
  and commit the output. `npm run gen:check` fails the build on drift.
  Router wording: edit `project/entry/router.md`, then run `npm run gen` (hook script and Cursor `.mdc`).
- **Every `SKILL.md` stays under 8192 bytes**, Codex's effective cap and the
  smallest of the four coding agents'. A test enforces it. When a skill grows
  past the cap, move material into `reference/*.md` beside it — that is
  **reorganisation, never compression**. Audit the split against the
  pre-split file line by line; do not drop meaning to make the number work.
- **Every `npx` call of this package in a skill is `npx -y @shopware-ag/sw-agentic-harness@<package version>`.** The version equals `package.json`'s `version`; it is updated with every version bump. Never write `@latest`, a range or a placeholder there. The tests enforce it.
- **Every `SKILL.md` carries the "Names" paragraph** directly under its title, word for word the same; a content test enforces it.
- **The default branch holds only released work.** A merge that changes the harness is followed by its release at once: the plugin is served from the default branch, so a fresh install between merge and release gets unreleased skills under the last version label.
- **Skills stay agent-neutral.** No `${CLAUDE_SKILL_DIR}`, no `$ARGUMENTS`, no
  `SendMessage` or `subagent_type`, no literal `.claude/…` path. Any prose that
  asks the user a question names both Claude Code's and Codex's question
  tools, not just one.
- **The result object is the model; `lib/render.mjs` is only a view.** Every
  command builds one body, `--json` prints it verbatim and the human summary
  is rendered from that same body — never assembled beside it. The renderer is
  pure `body -> string` with no I/O, so it is unit-tested in
  `test/render.test.mjs` without a terminal. Human text goes to stdout (it is
  the result); only the interactive picker and warnings go to stderr.
- **Test suites pass `--json`.** `test/helpers.mjs`'s `run()` appends it for
  every call; only a suite that is about the human output opts out with
  `{ json: false }`.
- **The installer never prompts, never fetches, and writes atomically.**
  Every file is written to a temporary path and renamed. A change that breaks
  any of those three properties is a change to the contract this package
  makes with its users, not an implementation detail — flag it explicitly in
  the change description.

## Working on the package

`scripts/` is developer tooling: run by hand and by CI, never shipped in the
published tarball, and never run on a user's machine.

`claude plugin validate <dir> --strict` resolves a directory to one manifest
and returns `contents: []` on its own, so run it against the three explicit
targets — `.claude-plugin/plugin.json`, `skills`, `agents` — and against the
plugin directory too (`claude plugin validate --strict .`).
Validate the retired marketplace without `--strict`
(`claude plugin validate ../.claude-plugin/marketplace.json`).
It has no plugins, and `--strict` fails on that warning.
