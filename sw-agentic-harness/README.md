# Shopware Ecosystem Agentic Harness

The `sw-*` skills and sub-agents for Shopware 6 projects: they turn a briefing
into a PRD, a PRD into a technical spec, a spec into tested code, and tested
code into a project wiki page.

It ships as **one npm package carrying an installer**, and for Claude Code also
as a **marketplace plugin**. The installer copies the skills and agents into
whichever coding agents your repository uses and registers the MCP servers and
permission rules they depend on. The plugin carries the skills, sub-agents and
routing hook; the configuration it needs is written once per project by the
installer's project step (see Distribution).

- Published by shopware AG under the MIT licence.
- Installs into **Claude Code, OpenAI Codex, GitHub Copilot and Cursor**.
- Zero runtime dependencies, and no install hooks: nothing executes on your
  machine except the CLI you invoke yourself.

## What it ships

| Component | Where | Contents |
| --- | --- | --- |
| Skills | `skills/` | 11 `sw-*` skills: `sw-setup`, `sw-discover-tender`, `sw-design-requirements`, `sw-design-solution`, `sw-implement-feature`, `sw-document-feature`, `sw-feature-status`, `sw-verify-feature` and its three verifiers (`-ac-tests`, `-architecture`, `-code-quality`) |
| Sub-agents | `agents/` | `sw-storefront-developer`, `sw-php-backend-developer`, `sw-admin-frontend-developer`, `sw-qa-engineer`, `sw-shopware-architect`, `sw-product-manager`, `sw-tender-editor`, `sw-editor-batch` |
| Codex adapters | `adapters/codex/` | The eight agents as Codex TOML roles — Codex plugins cannot ship sub-agents, so the installer writes these into `.codex/agents/` |
| Copilot adapters | `adapters/copilot/` | The same eight as `.agent.md`, with Claude tool names mapped to Copilot's |
| Project files | `project/` | What the installer writes into your repository besides skills and agents: the router, the hook, the Cursor rule, permission rules and MCP servers — see `project/README.md` |
| Installer | `lib/` | The `sw-agentic-harness` CLI (`lib/cli.mjs`) |

Every adapter is generated from `agents/*.md` at build time, committed, and
diff-checked in CI — so a bad mapping is a red build here, never a broken
install on your machine.

### The knowledge base and the editors

The knowledge-base MCP server (`@shopware-ag/sw-dev-knowledge-base-mcp`)
is its own npm package. This package registers it as an MCP server; it does not
contain it. The knowledge-base server is also listed in the MCP Registry as
`io.github.ShopwareOpenFoundations/sw-dev-knowledge-base-mcp` — a separate discovery-catalogue
identity, not an npm package name — and can be run standalone in any stdio MCP
client without this harness.

The Specs Editor and the Tender Discovery Tool ship inside this package: the
folders `sw-specs-editor/` and `sw-tender-discovery-tool/` hold their code, and
their skills `sw-specs-editor` and `sw-tender-discovery-tool` are installed with
the rest. Each is also a command group of the CLI:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor guide
npx -y @shopware-ag/sw-agentic-harness@latest sw-tender-discovery-tool guide
```

Every editor call in the skills names this package's exact version
(`@shopware-ag/sw-agentic-harness@<version>`), so a skill and the program it
runs are always the same version.

## Distribution

Two channels carry the same skills and sub-agents.

| Channel | Hosts | Install |
| --- | --- | --- |
| npm installer | Claude Code, Codex, Copilot, Cursor | `npx -y @shopware-ag/sw-agentic-harness@latest install` (see Install) |
| Claude Code marketplace plugin | Claude Code | the two commands below |

The plugin is `sw`, from the marketplace `shopware-ai-coding-tools`
(`shopwareLabs/ai-coding-tools`). Plugin skills read `/sw:sw-<skill>` and sub-agents `sw:sw-<agent>`; the bare `/sw-<skill>` works in both modes unless another command uses the name.

Install:

```text
/plugin marketplace add shopwareLabs/ai-coding-tools
/plugin install sw@shopware-ai-coding-tools
```

- **Project scope (recommended):** `claude plugin install sw@shopware-ai-coding-tools --scope project`
  writes the entry into the committed `.claude/settings.json`. That turns the
  plugin on for your collaborators but does not download it: each one installs it
  once per clone.
- **User scope** works the same way for a session started in a Shopware project
  that holds the lock; it is not available in cloud sessions.
- **The project step.** The plugin cannot ship settings, permission rules, MCP
  servers or entry files. Run this once per Shopware project and commit the result:

  ```bash
  npx -y @shopware-ag/sw-agentic-harness@latest apply --yes --config-only --agent claude-code
  ```

  It writes the lock, the MCP servers, the permission rules, the sandbox setting
  and the router block. It writes no skills, sub-agents or hook script. Without
  the lock the plugin's hook stays silent and the skills stop with one message
  that names `sw-setup`; run `sw-setup` and it offers the project step.
- **One mode per host.** In one project a host gets the harness from the
  installer copy in the repository or from the plugin, never from both. The lock
  records it as `agents.<host>.mode` (`installer` or `plugin`; no mode reads as
  `installer`). Only Claude Code can be `plugin`; Codex, Copilot and Cursor are
  always `installer`. A run over several hosts applies each in its recorded mode.
- **Switching.** `apply --yes --config-only --switch --agent claude-code` moves
  Claude Code to the plugin: it lists, then removes, the files the lock owns and
  nobody edited, keeps and reports the edited ones, and removes the hook
  registration. Cursor then gets its own `.cursor/skills` and `.cursor/agents`.
  `apply --yes --switch --agent claude-code` moves back to the installer copy
  and removes those Cursor copies. A full `apply` for Claude Code in installer
  mode also writes `enabledPlugins` `false` for this plugin into
  `.claude/settings.json`, so a developer's user-level plugin does not load a
  second copy; override it in `.claude/settings.local.json`.
- **Which mode.** Solution partners with several client projects: the installer,
  so each repository pins its own harness version. A team with one project: the
  plugin at project scope, or the installer.
- **Version.** The lock records the expected version; `sw-setup` reports a
  plugin that differs.
- **Earlier user-level installs.** `install`, `apply` and `plan` refuse
  `--scope user`: use the plugin at user scope for Claude Code; Codex, Copilot
  and Cursor install per project. `uninstall --scope user` removes a user-level
  install from an earlier release.

## Commands

| Command | What it does |
| --- | --- |
| `install` | installs into the resolved coding agent(s) (see Flags below); the same as `apply --yes` |
| `agents` | shows, or with `--agent` sets, in the lock, the coding agents this project targets |
| `status` | read-only; the target agents, what is installed, what drifted, and each agent's `skills_dir` |
| `plan` | the exact changes, written as a diff; writes nothing |
| `apply --yes` | performs them |
| `uninstall --yes` | removes the harness, its tool state and temp files; lists what stays (see Uninstall) |
| `guide` | the install protocol, the single source of truth |

Flags: `--agent claude-code|codex|copilot|cursor` (repeatable), `--root <path>`
(default the current directory), `--yes` (required by `apply` and `uninstall` —
`install` implies it), `--config-only` and `--switch` (see Distribution), `--json`
and `--verbose` (see Output below). `--scope user` exists only on `uninstall`
and `status`, to remove or report a user-level install made by an earlier
release; `install`, `apply` and `plan` refuse it.

`install`/`apply` resolve which coding agent(s) to write into, in order:
`--agent` if given; else the target agents in the lock; else the agents the
lock already records as installed (a re-run needs no question); else, with a terminal
attached, an interactive picker; else exit 2 with the four
`install --agent <a>` commands as `help` — it never guesses and never hangs.
`plan` writes nothing, so with none of these it previews all four and says so.

The target agents live in the lock (`targets`), which is committed, so a fresh
clone installs for the same agents without asking. Marker directories such as a
bare `.vscode/` only produce `candidates`; they never make an agent a target.
`agents --agent <a>` (repeatable) sets exactly those agents and writes nothing
else; the first `install` with `--agent` or the picker sets them too. Once set,
`status` judges only those agents (the others report `not-targeted`) and
`apply --yes` runs without `--agent`. Changing them, or declining a rule,
changes the committed lock and so applies to every developer of the project.
`uninstall` always covers every agent and removes the lock with them.

### Output

`install`, `status`, `plan` and `uninstall` print a short human summary on
stdout — what changed, grouped by coding agent, and the restart each one
needs. When nothing changed, that is a single line. Conflicts, drift and
manual steps are always shown in full, with the file and the remedy, because
those are the only things you have to act on.

`--json` prints the result object instead: the same body, with the per-file
detail, a `next_step` on every success and a `help` array of runnable commands
on every error. **Anything parsing this output must pass `--json`.**
`--verbose` keeps the human summary but adds the per-file detail.

## Install

```bash
npx -y @shopware-ag/sw-agentic-harness@latest install
```

Want to look first? `status` is read-only and `plan` prints the diff; neither
writes anything.

Then restart your coding agent — every host reads its configuration at startup.
The command's output tells you which ones and how.

Then run the `sw-setup` skill in that agent. The installer only writes the
harness files; `sw-setup` checks and completes everything else the skills need
— `vendor/`, Node, `shopware-cli`, the knowledge-base MCP, the acceptance-test
project and its Playwright browsers, the per-plugin test scaffolding, and the
optional editor add-ons. It prints one readiness table and is done when every
row is ticked.

`apply` refuses without `--yes`. Neither `apply` nor `install` prompts for
consent — typing the verb, or passing `--yes`, is the consent — but with no
`--agent`, no target agents in the lock, no existing lock and no terminal (Codex's question tool does not
block outside Plan mode, and CI has no terminal either), it exits 2 rather
than guess. Add `--agent claude-code` (repeatable) to install into one agent.
Every install is per project — nothing is written under `~`.

### What it writes

| Host | Skills | Sub-agents | MCP | Settings |
| --- | --- | --- | --- | --- |
| Claude Code | `.claude/skills/` | `.claude/agents/` | `.mcp.json` | `.claude/settings.json` |
| Codex | `.agents/skills/` | `.codex/agents/*.toml` | `.codex/config.toml` | `.codex/config.toml` |
| GitHub Copilot | `.github/skills/` | `.github/agents/*.agent.md` | `.mcp.json`, `.vscode/mcp.json` | — |
| Cursor | reads Claude's | reads Claude's | `.cursor/mcp.json` | — |

Each agent's entry file gets a managed block too, and Claude Code and Codex
get a `SubagentStart` hook — see the next section.

### What the installer adds to your agent entry files and hooks

A general-purpose agent only follows the knowledge-base, wiki and guideline
discipline once an `sw-*` skill starts. In plain plan mode, and in the research
sub-agents it spawns, it reads code instead. The installer closes that gap in
two places. `sw-setup` shows both, verbatim, before it asks for its yes.

**1. A router block in the entry file each agent already reads.** About 20
lines, inside a managed fence (`<!-- >>> managed by … block=harness -->`).
It says which source answers which question — the project wiki for features,
the knowledge base for stock behaviour and mechanisms, guidelines and ADRs for
architecture and code — and how to cite them. It names no skill or sub-agent.
The text is `project/entry/router.md`.

| Agent | Block goes into (first match wins) |
| --- | --- |
| Claude Code | the `AGENTS.md` that a `CLAUDE.md` imports with `@AGENTS.md`; else root `CLAUDE.md`; else `.claude/CLAUDE.md`; else, with only `CLAUDE.local.md`, a new root `CLAUDE.md`; else `AGENTS.md` (needs Claude Code v2.1.277 or later) |
| Codex | `AGENTS.md` (a root `AGENTS.override.md` replaces it for Codex: the installer warns) |
| GitHub Copilot | `.github/copilot-instructions.md`; else `AGENTS.md` |
| Cursor | root `AGENTS.md`; else its own `.cursor/rules/sw-shopware-knowledge.mdc` with `alwaysApply: true` |

- An `AGENTS.md`-only project never gets a `CLAUDE.md`.
- `CLAUDE.local.md` and `AGENTS.override.md` are never written. A symlinked
  `CLAUDE.md` (for example to `AGENTS.md`) is left untouched; the block goes to
  `AGENTS.md`.
- The target is resolved again on every `status`, `plan` and `apply`. Add a
  `CLAUDE.md` later and Claude Code's block moves to it; the block left behind
  is removed.
- A block from an earlier release is upgraded in place.

**2. A `SubagentStart` hook** that injects the same router into research
sub-agents. One zero-dependency Node script, `sw-knowledge-routing.mjs`, prints
the router as `additionalContext` and always exits 0.

| Agent | Script | Registered in | Fires for |
| --- | --- | --- | --- |
| Claude Code | `.claude/hooks/` | `.claude/settings.json`, matcher `Explore\|Plan` | Explore and Plan |
| Codex | `.codex/hooks/` | `.codex/hooks.json`, no matcher | every sub-agent type |

Your own hooks stay; ours sits beside them and uninstall removes only ours.
Codex loads project `.codex/` config, hooks and rules only for a trusted project: open the project once in Codex and accept the trust prompt; `sw-setup` shows whether it is trusted.
Claude Code runs the hook only in a trusted workspace. Codex asks each user to
approve it once with `/hooks`, and the project must be trusted.

**Coverage.** ✅ deterministic · ◐ needs a trust step or depends on the model.

| Context | Claude Code | Codex | Copilot | Cursor |
| --- | --- | --- | --- | --- |
| Main thread, including plan mode | ✅ block | ✅ block | ✅ block | ✅ block |
| Built-in research sub-agents | ✅ hook (untrusted workspace: ◐ router line) | ✅ hook (before `/hooks` approval: ◐ router line) | ◐ router line | ◐ router line |
| Our `sw-*` sub-agents | ✅ block | ✅ hook | ◐ router line | ◐ router line |
| Implementation (main thread) | ✅ block | ✅ block | ✅ block | ✅ block |

"Router line" is the router's own rule: spawning a sub-agent → paste the
router and the Shopware `major.minor` into its prompt.

### The lock

The installer's own record — what it wrote, the target agents, the rules you
declined — is one file, `.agents/sw-agentic-harness.lock`, in the project root.
Commit it with the installed skills, agents and host configuration: one install
then serves every developer of the project, and an update is a change to commit.
It is never gitignored and holds no per-machine value (no timestamp, platform or
absolute path), so two installs of the same version into different folders give
byte-identical files. Text files are hashed with LF line endings, so a checkout
with `core.autocrlf=true` reports no drift. The install creates `.agents/` only
when it is not there yet and removes it on `uninstall` only then, when it is
empty (Codex already reads skills from `.agents/skills/`; no host reads a file
at the top of `.agents/`). A user-level install by an earlier release left its lock at
`~/.agents/sw-agentic-harness.lock`; `uninstall --scope user` removes it. The harness
writes nothing else into the project, except one managed `.gitignore` block listing only `/var/.sw-agentic-harness/` when the project's `.gitignore` has no `var/` ignore rule (a Shopware project's `/var/*` already covers it).

### Tool state

The Specs Editor, the Tender Discovery Tool and `sw-verify-feature-ac-tests` write their state to
`var/.sw-agentic-harness/<tool>/` (`sw-specs-editor/`, `sw-tender-discovery-tool/`, `sw-verify-feature/`),
never committed. The root is the folder a tool is started in, which must hold `.agents/sw-agentic-harness.lock`;
nothing walks up, `--root` overrides it, and a tool started elsewhere refuses with one message. A lock in
`~/.agents/` never makes `~` a root.

### What it will not do

- **It never overwrites a file it did not install.** A file already at one of
  these paths that differs from ours is reported as a conflict and left alone.
- **It never overwrites your edits.** Once installed, a file you change is
  reported as drift and skipped on every later run.
- **It never removes or loosens an existing rule.** Permission lists are merged.
  A rule you delete after install is remembered as declined and never re-added.
- **It never rewrites a config with comments.** A JSONC `.vscode/mcp.json`
  becomes a manual step with the exact snippet, rather than losing your notes.
- **It writes atomically.** Every file is written to a temporary file and
  renamed, so an interrupted run cannot truncate your settings.

### Uninstall

```bash
npx -y @shopware-ag/sw-agentic-harness@latest uninstall --yes
```

It needs the lock at `.agents/sw-agentic-harness.lock`; without one it removes
nothing. It removes the harness for every agent at once, even what you edited:
the `sw-*` folders the install created (whole, whatever you added inside), the
files and config entries it wrote into shared folders (a shared folder the
install created goes only once empty; `.claude`, `.codex`, `.cursor`,
`.github` and `.vscode` are never removed, `.agents` only when the install
created it and nothing else is in it), the Specs Editor
and Tender Discovery Tool skills, the tool state and temp files
(`var/.sw-agentic-harness/`) and, on a run without errors, the lock. After an error the lock keeps only what failed, so a
re-run resumes. Committing the result removes the harness for every developer
of the project.

Kept and listed under `kept` (in `--json`; grouped by reason in the summary):
nothing at or under a symlink is removed or rewritten, a `sw-*` folder holding
a symlink stays whole, a file that was there before install stays, and so does
a config file that is no longer valid JSON or now uses JSONC. What it never
touches, and what it lists as `left_in_place`, is in `guide` (step 6).

### From a skill

`sw-setup` is a stub: it runs `status --json`, renders the table, asks once,
and runs `apply --yes --json`. A skill always passes `--json`; the bare
commands print the human summary. It deliberately restates none of the
protocol, because an installed skill file goes stale and the CLI does not.
Anything that needs the protocol runs:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest guide
```

## Keeping it up to date

Two things update on different schedules.

| What | How it updates |
| --- | --- |
| This package — skills, sub-agents, permission rules, MCP registrations | `npx -y @shopware-ag/sw-agentic-harness@latest install` |
| The MCP servers (`ShopwareDevKnowledgeBase`, `playwright`) | With this package. They are registered at exact versions, so updating the harness and re-running `apply` moves them. |

### The editors

They move with this package: re-running `install` (or updating the plugin) brings
their skills along. `sw-specs-editor` backs the `--editor` flag on
`sw-design-requirements` and `sw-design-solution`. Each flag opens its own
single-document session — the PRD and the tech spec never share one — and
`sw-design-solution --editor` on a PRD path resolves to the spec, creating it
from the template if it does not exist. `sw-tender-discovery-tool` backs the
`--editor` flag and the `.xlsx` import on `sw-discover-tender`.

Re-running `install` is safe at any time: it rewrites only what it owns,
leaves anything you hand-edited alone (reported as drift), and records the new
version in the lock file. It prints one line when there was nothing to change.
Restart your coding agent afterwards — every host reads its configuration at
startup.

`@latest` matters. Without it, `npx` can reuse a copy already in its cache or
in this project's `node_modules`, so you would silently keep running the
version you first installed.

To look before you change anything: `... @latest status` reports
`installed_version`, any drift, and each agent's `skills_dir`. It writes
nothing.

## Prerequisites

| Requirement | Why | Check |
| --- | --- | --- |
| `shopware-cli` ≥ 0.16 | Every `bin/console` call and every build the agents run goes through it | `shopware-cli --version` |
| A running dev environment | `shopware-cli project console` proxies into the `web` container; without it you get `service "web" is not running` | `shopware-cli project dev` |
| Node ≥ 20.15 | The MCP servers and the editor tools run through `npx` | `node -v` |

PHP on the host is **not** required. The agents never call `php` or
`bin/console` directly, and never call webpack or vite directly — the storefront
ships both bundler configs and only the CLI knows which one applies to a given
version.

## Configuration

The installer writes these; `sw-setup` reports on them. Both are covered by
`apply --yes` above, so this section is what is being installed and why, not a
second step to run.

- the permission rules below, into `.claude/settings.json` (Claude Code) or
  `.codex/config.toml` (Codex);
- the `playwright` and `ShopwareDevKnowledgeBase` MCP registrations, with the
  `--project-wiki` path as `docs/project-wiki`, relative to the project root,
  unless `--project-wiki <path>` names another — Codex performs no variable
  expansion, so it is a literal, and relative so the committed files are the
  same on every machine;
- `sandbox.network.allowLocalBinding`, which the Specs Editor and Tender
  Discovery Tool loopback servers need.

Both servers are written into each host's own MCP config (`.mcp.json`,
`.codex/config.toml`, `.vscode/mcp.json`, `.cursor/mcp.json`) at `apply` time,
from `project/config/mcp-servers.json`. The package holds no `mcp.json` or
`.mcp.json` of its own.
In `.codex/config.toml` the KB tools are pre-approved (`default_tools_approval_mode = "approve"`)
because the KB server is read-only; other servers still ask.

### Pinned servers

`playwright` and `ShopwareDevKnowledgeBase` are registered at exact versions,
never `@latest`, a dist-tag or a range. The knowledge-base pin follows the
knowledge-base release and moves when the harness is released. The `playwright`
pin moves only by a deliberate edit in `project/config/mcp-servers.json`.

### Version rule

- The harness is pinned: every call an installed skill makes runs
  `@shopware-ag/sw-agentic-harness@<version>`, the version that installed it.
  A harness update is a deliberate change to the project.
- The knowledge base is pinned too: every MCP entry calls
  `@shopware-ag/sw-dev-knowledge-base-mcp@<version>`, the version this harness
  release carries. A project gets a new release by updating the harness and
  re-running `apply`.

### The permission rules

```json
{
  "permissions": {
    "deny": [
      "Edit(vendor/**)",
      "Edit(public/theme/**)",
      "Edit(public/bundles/**)",
      "Edit(custom/**/Resources/app/storefront/dist/**)",
      "Edit(custom/**/Resources/public/**)",
      "Bash(shopware-cli project ci*)"
    ],
    "allow": ["Bash(grep *)"]
  }
}
```

Why each group:

- **`vendor/**`** — an agent finds the "real" block fastest in core and can
  patch it there. Core edits are silently lost on the next `composer update` and
  break every other extension. The correct move is always `sw_extends` from
  `custom/plugins/<Name>/src/Resources/views/…`.
- **`public/theme/**`, `public/bundles/**`, `**/dist/**`, `**/Resources/public/**`**
  — compiled output. Editing it looks like it works and is overwritten by the
  next `theme:compile` or asset build.
- **`Bash(shopware-cli project ci*)`** — `project ci` is a CI build step; run
  against a working tree it deletes source files.

Do not add matching `Write(…)` entries. File-permission checks match on
`Edit(path)` rules only, and an `Edit(…)` rule already covers every
file-editing tool — `Write`, `Edit`, `MultiEdit`, `NotebookEdit`. A
`Write(path)` deny rule is inert and Claude Code warns about it on every start.

If your team uses enterprise managed settings, put the same `deny` array there
instead — it then applies across every repo without per-repo commits.

## Verifying the installation

```bash
# 1. the install is complete and undrifted
npx -y @shopware-ag/sw-agentic-harness@latest status

# 2. the toolchain the agents call actually exists
shopware-cli project console --help
shopware-cli project storefront-build --help
shopware-cli extension validate --help

# 3. the deny rules are live — ask the session to edit any file under
#    vendor/shopware/storefront/Resources/views/ and confirm it is blocked
```

`status` reports `state: "ok"` when every host is installed and nothing has
drifted. A second `apply --yes` is the other check: it must report everything
as `unchanged` and rewrite nothing.

Then run one real task: ask `sw-storefront-developer` for a trivial storefront
change (for example a `data-testid` on the header logo block). A correct report
contains the Locate proofs (template path, block name and the file it was found
in, other bundles providing that path), a `lint:twig` result, and a Playwright
assertion that the attribute appears in the rendered HTML. If any of the three
is missing, the configuration above is incomplete.

## What the agents do differently once configured

These are the behaviours the configuration above switches on:

- **Locate before writing.** No `{% block %}` is written until the template path
  is confirmed on disk, the block name is confirmed *in that file* (block names
  are not unique across the storefront), every other bundle providing the same
  relative path is listed, and — when the dev env is up — `debug:twig` has
  printed the matched and overridden files.
- **Lint, build, render as a gate.** `shopware-cli project console lint:twig
  <file>` after every Twig edit; `shopware-cli extension validate --full --only
  eslint,stylelint` after SCSS/JS; then cache/theme/`storefront-build`; then a
  render assertion. A `sw_extends` with a wrong path or a non-existent block
  name is a **silent no-op** — only the render assertion catches it.
- **Correct inheritance model.** `@Storefront` < `@Plugins` < one active-theme
  slot, `theme.json` `views` reordering, the silent two-bundle conflict, and
  never targeting your own namespace.

## Specs Editor

Reviews a PRD or a tech spec on a local page instead of in a wall of chat. The
agent starts a zero-dependency server on `127.0.0.1`. You select blocks, attach
notes, answer open questions and edit Excalidraw diagrams, then send a batch;
the agent applies it and replies on the page. Nothing runs until you send.
A filename ending in `-spec.md` opens a spec session, anything else a PRD
session; each document has its own chat, queue and port. The
`sw-design-requirements` and `sw-design-solution` skills take `--editor`.

```bash
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor guide     # the session protocol, read it first
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor start --doc specs/0007-x.md
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor status|poll|stop --doc specs/0007-x.md
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor overview   # every feature, its three phases, the next command
```

- The project root is the folder the command runs in. It must hold
  `.agents/sw-agentic-harness.lock`; nothing walks up. `--root` overrides it.
- Session state lives in `var/.sw-agentic-harness/sw-specs-editor/<slug>-prd|-spec/`,
  covered by Shopware's `/var/*` ignore rule.
- Exit codes: 0 success, 1 server unreachable, 2 usage error.
- The server binds `127.0.0.1` only and closes about 60 s after the page stops
  beating. The browser fetches the Excalidraw bundle from a pinned CDN when you
  open a diagram; offline, the page shows the stored SVG.
- Code: `sw-specs-editor/` (`bin/`, `lib/`, `page/`, `test/`).

## Tender Discovery Tool

Renders a tender analysis (`specs/rfp-NNNN-slug-analysis.md`, written by
`sw-discover-tender`) as one live page. You confirm scope items, answer client
questions, edit the Client Response and Internal note, and run the
partner-profile wizard. Notes and decisions queue until Send; only a batch
(`intake`, `analyze`, `reestimate`, `notes`, `export`) spawns an agent. The
skill starts it with `sw-discover-tender ... --editor`.

```bash
npx -y @shopware-ag/sw-agentic-harness@latest sw-tender-discovery-tool guide
npx -y @shopware-ag/sw-agentic-harness@latest sw-tender-discovery-tool start --doc specs/rfp-0001-x.xlsx
npx -y @shopware-ag/sw-agentic-harness@latest sw-tender-discovery-tool status|poll|stop --doc specs/rfp-0001-x-analysis.md
npx -y @shopware-ag/sw-agentic-harness@latest sw-tender-discovery-tool export specs/rfp-0001-x-analysis.md
```

- Other subcommands: `import`, `intake`, `apply`, `confirm`, `unconfirm`,
  `accept`, `reject`, `assume`, `answer`, `patch`, `move`, `skip`, `restore`,
  `info`, `tokens`, `profile`, `check`, `report`; `sw-tender-discovery-tool guide`
  lists them with their arguments.
- Reads `.xlsx`, `.csv` and PDF sources. An `.xlsx` export is written into a copy
  of the client's workbook, `<base>-response-v<n>.xlsx`, never over an existing file.
- Same root rule as the Specs Editor. State lives in
  `var/.sw-agentic-harness/sw-tender-discovery-tool/` (per-tender session folders
  and the partner profile, `partner-profile.md`, shared by every tender in the
  checkout). The analysis and the source stay where you put them; nothing is
  written to `specs/` except by the skill.
- Needs Node >= 20.15 (`zlib.crc32`). Money never enters the analysis; `check --write`
  scans for it.
- Code: `sw-tender-discovery-tool/` (`bin/`, `lib/`, `page/`, `test/`).

## Network and data

Everything the plugin and the installer run, send or fetch:

- **npm downloads, on your command or your agent's start.** `npx -y` fetches
  from the npm registry the exact-pinned packages `@shopware-ag/sw-agentic-harness`
  (the installer and the editors; skills call their own version),
  `@shopware-ag/sw-dev-knowledge-base-mcp` and `@playwright/mcp`. The README's
  own commands use `@latest`; every MCP registration and every skill call is an
  exact version.
- **`sw-setup`.** One read-only `npm view @shopware-ag/sw-agentic-harness version`
  to compare versions; a failure reports "could not check". Its project fixes
  (`composer install`, `npm install` of the acceptance-test packages,
  `npx playwright install`) run only after you answer yes.
- **MCP servers** run locally as child processes of your coding agent.
- **Editors.** The Specs Editor and the Tender Discovery Tool bind `127.0.0.1`
  only. The browser loads Excalidraw 0.18.0 from `esm.sh` when you open a diagram;
  offline, the page shows the stored SVG. The editors read the local process
  table (`ps`) to tell whether the coding agent is still running.
- **Routing hook.** The plugin's `SubagentStart` hook prints the router text and
  reads only whether `.agents/sw-agentic-harness.lock` exists.
- **No telemetry.** Nothing in the plugin, the installer or the editors sends
  usage data anywhere. No install script runs on `npm install`.
- Your coding agent's own provider receives your prompts under its own policy.

## Privacy

shopware AG collects no data through this package. See
[PRIVACY.md](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/blob/master/sw-agentic-harness/PRIVACY.md).

## Support and security

- Questions and bugs: [GitHub Issues](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/issues).
- Security reports: privately, through the advisory flow in [SECURITY.md](SECURITY.md).

## Example prompts

Each runs the named skill:

- `Set up the project` — `sw-setup`: prints one readiness table for the dev and
  test environment and offers the missing steps.
- `Write a PRD for a wishlist share link from this briefing: <text>` —
  `sw-design-requirements`: asks the clarifying questions, then writes
  `specs/<id>-slug.md`.
- `Feature status` — `sw-feature-status`: one table of every feature in
  `specs/`, its three phases and the next command. Read-only.
- `Scope this RFP: specs/rfp-0001-x.xlsx` — `sw-discover-tender`.

## Reviewing

No test account is needed: nothing in this package signs in. Prerequisites:
Node >= 20.15, `shopware-cli` >= 0.16 with a running dev environment, and a
Shopware 6 project with `vendor/` (see Prerequisites). Install the plugin or the
installer as above, run the project step, restart the coding agent and run
`sw-setup`.

## Working on the package

```bash
# regenerate every host adapter after editing an agent or a skill
npm run gen

# what CI checks
npm run gen:check
npm test                        # the full suite, zero dependencies
node scripts/check-pack.mjs     # the tarball matches the files allow-list
claude plugin validate .claude-plugin/plugin.json --strict
claude plugin validate skills --strict
claude plugin validate agents --strict
claude plugin validate ../.claude-plugin/marketplace.json   # retired marketplace: no --strict, it has no plugins
```

`claude plugin validate <dir>` resolves a directory to one manifest and returns
`contents: []`, so it is not a sufficient gate on its own — hence the explicit
targets. Also run `claude plugin validate --strict .` for the plugin
directory.

`scripts/` is developer tooling, run by hand and by CI. It is not in the
published tarball and never runs on a user's machine.

### Publishing

This folder is the published package; its `package.json` has no `private` field.
A `harness-v<x.y.z>` tag runs `.github/workflows/release.yml` at the repository root, which publishes over npm trusted publishing.
Run `node scripts/check-pack.mjs` first to check the tarball.

### The plugin manifests

`plugin.json` and `.claude-plugin/plugin.json` are the Claude Code plugin
manifests; CI keeps them valid and their versions equal to `package.json`.
The repository root's `.claude-plugin/marketplace.json` is a retired marketplace;
the plugin is listed in `shopwareLabs/ai-coding-tools`.

### Every `SKILL.md` is capped at 8 KB

Codex's effective skill-body limit is the smallest of the four coding agents', so it is
the budget every skill is written to. Overflow lives in `reference/*.md` beside
each `SKILL.md`, loaded on demand. A test enforces the cap, so the gate is
mechanical rather than a review habit.

## Troubleshooting

| Symptom | What it means | What to do |
| --- | --- | --- |
| `state: "conflict"` | A file we did not install already sits at that path. It is never overwritten. | Move or delete the existing file, or `--agent`-scope the run away from it, then re-run `apply`. |
| `state: "drift"` | You (or something else) edited a file this installer wrote. It is left alone on every later run. | Nothing to fix — this is by design. Re-run `status` to confirm it is the only thing reported. |
| A manual step for `.vscode/mcp.json` | That file is JSONC (comments or trailing commas). Rewriting it would destroy your notes, so it is never touched automatically. | Add the printed snippet to `.vscode/mcp.json` yourself, under the `servers` key. |
| `.codex/` reported read-only | Codex's default workspace-write sandbox makes `.codex/` and `.agents/` read-only from inside a Codex session. | Run the installer from a plain shell, not from inside Codex. |
| A manual step for `[agents]` in `.codex/config.toml` | An unfenced `[agents]` table already exists. TOML forbids a duplicate table header, and the installer never edits lines it did not write. | Add `max_threads = 4` to your existing `[agents]` table by hand. |
| An MCP server that will not start after install | Usually a stale or unpublished package version, or a registry/network problem reaching npm. | Run the server's `npx` command directly (see the registration in your host's MCP config) to see the real error; `npm i -D` the package first if the registry needs auth. |

## Licence

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 shopware AG.
