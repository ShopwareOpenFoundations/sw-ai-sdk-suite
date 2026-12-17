# Changelog

All notable changes to the Shopware Ecosystem Agentic Harness are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
versioning is [semver](https://semver.org/) — `0.x` until the first stable
release.

## [Unreleased]

### Changed

- The Claude Code plugin moves to the marketplace `shopware-ai-coding-tools` (`shopwareLabs/ai-coding-tools`): install `sw@shopware-ai-coding-tools`. The plugin switch in `.claude/settings.json` names the new id.
- The marketplace `shopwareopenfoundations-sw-ecosystem` is retired: no plugins, `sw` renamed to `null`.
- Migration: uninstall `sw@shopwareopenfoundations-sw-ecosystem` at its scope, run `claude plugin marketplace remove shopwareopenfoundations-sw-ecosystem`, run `claude plugin marketplace add shopwareLabs/ai-coding-tools`, install `sw@shopware-ai-coding-tools` at the same scope. See `docs/setup/uninstallation.md`, section "Moving from the old marketplace".
- Projects set up by the installer keep their old `false` plugin-switch key until `uninstall` removes it.

## [0.1.21] - 2026-12-15

### Added

- Claude Code plugin channel: `sw` from the marketplace `shopwareopenfoundations-sw-ecosystem`; the plugin carries the skills, sub-agents and a routing hook that stays silent outside a project holding the lock.
- `apply --config-only`, the project step for Claude Code in plugin mode: lock, MCP servers, rules, sandbox setting and router block, no skills or sub-agents.
- One mode per host in the lock (`agents.<host>.mode`, `installer` or `plugin`; no mode reads as `installer`), reported by `status`, and `--switch` to change Claude Code's mode.
- A plugin switch (`enabledPlugins` `false`) written into `.claude/settings.json` by a full Claude Code `apply`, so a developer's user-level plugin does not load a second copy.
- `PRIVACY.md`, the plugin icon, and README sections on distribution, network and data, support, example prompts and review.
- A "Names" paragraph in every `SKILL.md`: bare sub-agent and skill names resolve to the plugin-prefixed name.

### Changed

- The installer CLI moved from `bin/cli.mjs` to `lib/cli.mjs`; the `sw-agentic-harness` command is unchanged.
- Skills carry an exact `@shopware-ag/sw-agentic-harness@<version>` self-pin instead of the `{{HARNESS_PACKAGE}}` placeholder.
- `sw-setup` reads the host's mode from the lock, offers the project step when there is no lock and reports a leftover user-level install.
- `SECURITY.md`: the editors ship in this package and are in scope.
- MCP servers are registered with exact versions (playwright 0.0.87, KB 0.1.10) instead of `@latest`. They update with the harness and `apply`, no longer on every launch.
- The licence holder is Shopware AG.

### Removed

- `--scope user` for `install`, `apply` and `plan`; it exits 2 and names the plugin. `uninstall --scope user` and `status --scope user` stay.

## [0.1.20] - 2026-12-13

### Changed

- Docs: README "Publishing" note on the tag-driven release and the pack check.

## [0.1.19] - 2026-12-13

### Changed

- Include the Codex approval config for the SW Dev KB.
- AH E2E test-run fixes: Codex project access status, Windows path fixes.
- Phase 2 of the repository topology change.

## [0.1.18] - 2026-12-09

### Changed

- Released from `master` after pull request #14 was merged. 0.1.17 was tagged on
  the `feat/uninstall-scope` branch and its release commit never reached
  `master`; 0.1.18 carries the same changes with the version files on `master`.

## [0.1.17] - 2026-12-09

### Changed

- **`uninstall` removes the whole harness, not only what the lock records.** It
  deletes, even if you edited them, the `sw-*` folders the install created
  (whole; recorded in the lock's `created_dirs`), the files and config entries it
  wrote into shared folders (a shared folder the install created goes only once
  it is empty; `.agents`, `.claude`, `.codex`, `.cursor`, `.github` and `.vscode`
  are never removed), the Specs Editor and Tender Discovery Tool skills, the tool state and temp files `specs/.editor/`,
  `specs/.rfp/`, `var/verification-screenshots/` and `var/sw-ai-sdk/tender/`, and,
  on a run without errors, the lock, the targets file and `sw-setup`'s note. After
  an error the lock keeps only what failed. With no lock it removes nothing.
  Kept and listed under `kept`: nothing at or under a symlink (a `sw-*` folder
  holding one stays whole), files that were there before install (the lock's
  `foreign`), and a config file that is no longer valid JSON or now uses JSONC.
  Rule arrays the install created are removed again. It never touches `specs/`
  documents, `docs/project-wiki/`, `tests/acceptance/`, plugin code and test
  scaffolds, `.gitignore` lines or anything else under `var/`. The `--json` body
  adds `purged`, `pruned_dirs` and `left_in_place`; the human output adds "Also
  removed" and "Kept".
- **BREAKING: `uninstall` no longer takes `--agent`; it removes the harness for every agent at once.**
  The refusal message now reads "unknown option --agent: uninstall covers every agent; nothing was removed".
- **`apply` never writes through a symlink.** A symlinked target or folder on its path is reported as a conflict and recorded as the user's; a symlinked `CLAUDE.md` sends Claude Code's block to `AGENTS.md`. Nothing at or under a symlink is removed or rewritten by `uninstall`; such paths, the lock included, are listed as kept.
- **Locks from v0.1.16 or older have no `created_dirs`.** Removing such an install
  can leave empty top-level folders (`.agents`, `.codex`, `.cursor`, `.vscode`) and
  an empty `"deny": []` in `.claude/settings.json`; remove them by hand.
- **Projects that ran `uninstall --agent` with an earlier version:** that run
  reverted every agent's config entries and dropped the other agents' files
  from the lock, so `uninstall --yes` cannot remove those files. To remove the
  harness completely, delete by hand: the `sw-*` skill directories under
  `.claude/skills/`, `.agents/skills/`, `.github/skills/` and `.cursor/skills/`;
  the `sw-*` agent files (`.md`, `.toml` or `.agent.md`) under `.claude/agents/`,
  `.codex/agents/`, `.github/agents/` and `.cursor/agents/`;
  `.claude/hooks/sw-knowledge-routing.mjs`, `.codex/hooks/sw-knowledge-routing.mjs`
  and `.cursor/rules/sw-shopware-knowledge.mdc`. A router block an older version wrote
  through a symlinked `CLAUDE.md` is now kept as "symlink" on uninstall; remove
  it by hand.

### Fixed

- **Counts match what ships.** `guide` and the README name 11 skills and
  8 sub-agents (Codex and Copilot adapters included).
- **A full uninstall leaves no `var/sw-ai-sdk/` of its own.**
- **Chat runs of the design skills keep asking until the document is ready.**
  Only editor mode had a rule for a run that ends below readiness, so in a chat
  run, above all on Codex, `sw-design-requirements` and `sw-design-solution`
  stopped at a report under 90% or 5/5 with no question for the user. Both
  skills now read their reference files before the first question, ask the
  questions of a round together (with a chat fallback on any host whose
  question tool does not wait for the answer, such as Codex outside Plan mode), and keep closing gaps in the
  same run until the document is ready, a question is waiting for the user, or
  no step can close a gap. 90% or 5/5 now means nothing is left to ask: a PRD
  is capped at 89% while a requirement was decided by the agent, and a spec
  runs a *Choice audit* so an option the user should pick is asked instead of
  settled by the architect; a choice about what users see is routed to the PRD
  session. A run that ends with a `proposed` ADR recaps it
  (title, topic, proposed decision, alternative, file) and can record an
  explicit Accept given in chat. A ready document ends with the command to run
  next.
- **A spec for a new plugin no longer deadlocks `sw-implement-feature`.** The
  skill required the plugin's PHPUnit files before the first AC, while the
  spec's AC-1 was the step that created the plugin, and `sw-setup` only checks
  plugin folders that already exist. `sw-design-solution` now writes a
  *Plugin bootstrap* block in §3 (names, files, test setup, commands, expected
  result), required for C-4. `sw-implement-feature` executes it before the
  first AC and goes on in the same run; it stops and points to
  `sw-design-solution`, not `sw-setup`, when the block is missing.
- **A spec decision disproved by implementation is recorded, not lost.**
  `sw-design-solution` accepted a mechanism found in `vendor/` as proof of its
  effect; a permission decision passed review and failed at the first
  authenticated request. A decision that depends on runtime context (ACL,
  sales channel, cache, event order) is now covered by the tests of the ACs
  that use it. When `sw-implement-feature` finds the spec wrong, it blocks
  only the affected ACs, finishes the others, writes the finding into the
  spec (decision marked unverified, §5 `[implementation]` row, C-3 `No`,
  header status *In progress* with the confidence recomputed) and ends with
  the `sw-design-solution` command, which treats the finding first, in chat
  and in the Specs Editor.
- **Browser tests run where the browsers are.** `sw-implement-feature` looked
  for Chromium only in the Linux folder `~/.cache/ms-playwright`, so it sent
  the user to `sw-setup` while Chromium was installed on the macOS host. It
  now checks the host and the web container in the folders `sw-setup` lists,
  uses the place that has Chromium and passes it to `sw-qa-engineer`, which
  runs Playwright there. `sw-setup` checks both places too, without the
  network.
- **New plugins pass the package check from the start.** Two implemented
  plugins failed `shopware-cli extension validate` with 28 errors each:
  no license, author, icon, manufacturer or support links, and descriptions
  shorter than 150 characters. One also allowed Shopware versions older than
  the API it used. The *Plugin bootstrap* block of the spec now has a
  *Package metadata* row and asks for descriptions of 150 to 185 characters
  and a `shopware/core` lower bound checked against the APIs the spec uses.

## [0.1.16] - 2026-11-30

### Added

- **`sw-feature-status` skill.** One read-only table of every feature in
  `specs/`: the state of its PRD, tech spec and implementation, and the next
  command to run.
### Fixed

- **Verification no longer loops on "not fully verified" when runs overlap.**
  `sw-verify-feature` runs its verifiers in parallel, and `sw-implement-feature`
  runs the ACs of a group in parallel, all against one test database. Two runs
  writing the same fixture rows deadlock, and InnoDB rolls back one run's whole
  test transaction, so a random AC failed with `SAVEPOINT ... does not exist`. Every PHPUnit run, cache clear and `theme:compile` now goes
  through `flock /tmp/sw-test-run.lock timeout 600` inside the web container (a
  run stuck for 10 minutes is killed, so the lock is always released), a failure with
  that message is re-run alone before it is scored, and `sw-implement-feature`
  stops after a second verification run instead of looping.
- **Editor runs below readiness now always raise new questions.** An answers-only
  batch skipped the checks and raised no new question, so a PRD under 90% or a
  spec under 5/5 was left with nothing to answer. Editor mode of
  `sw-design-requirements` and `sw-design-solution` now closes each remaining
  gap in the same run: it raises advised questions or runs the missing check,
  even in a light batch, and ends below readiness only when neither is possible.
### Added

- **`sw-editor-batch` sub-agent.** A lean worker that runs exactly one Specs
  Editor batch: it invokes the design skill it is given, lets the skill post
  its own replies to the page and returns one line. It carries only the tools a
  batch needs, so it starts from about 23k tokens of context instead of about
  39k for a general-purpose agent. It pins no model: it inherits the session's.
  The Copilot adapter drops `Skill`, which has no Copilot equivalent.

### Fixed

- **Editor runs below readiness now always raise new questions.** An answers-only
  batch skipped the checks and raised no new question, so a PRD under 90% or a
  spec under 5/5 was left with nothing to answer. Editor mode of
  `sw-design-requirements` and `sw-design-solution` now closes each remaining
  gap in the same run: it raises advised questions or runs the missing check,
  even in a light batch, and ends below readiness only when neither is possible.

- **PRD IDs no longer collide across developers.** A new PRD takes its ID from
  the feature's ticket key, whatever the tracker (`SHOP-12`, `GH-45`), so the
  file becomes `specs/SHOP-12-slug.md` and the test markers `SHOP-12-AC3`. The
  key keeps its prefix, so `SHOP-12` and `BACKEND-12` never clash; a key made
  of digits only gets a prefix. Without a ticket the PRD falls back to the
  local highest number plus 1, and a collision is renamed by hand. PRD and spec
  carry an `**ID**` row, and skills and agents use `<id>` instead of the 4-digit
  `NNNN`. The lock script `reference/claim-number.md` is removed.

## [0.1.15] - 2026-10-22

### Fixed

- **CI's tarball round-trip passes again.** The fixture's first `apply` names
  its four agents and both applies pass `--json`, matching the CLI's agent
  resolution and JSON-on-request output.

## [0.1.14] - 2026-10-22

### Changed

- **The knowledge-routing hook now reaches Plan Mode and Explore agents.**
  The installer writes the router into each target agent's entry file and
  wires a routing hook (Claude Code and Codex) and a Cursor rule from
  `project/`; the Codex and Copilot agent adapters move under `adapters/`.
- **`sw-setup` status report tidied** — rows and the skill text updated.

## [0.1.13] - 2026-10-21

### Changed

- **The installer sets up only the coding agents a project targets.** The
  target agents are anchored in `sw-ecosystem-agentic-harness.json`, next to
  the lock file, by `agents --agent <a>` or by the first `install` with
  `--agent` or the picker. Marker directories such as a bare `.vscode/` only
  produce candidates and never make an agent a target. Once anchored,
  `status` judges only those agents (the others report `not-targeted`),
  `apply --yes` runs without `--agent`, and `uninstall` prunes what it removes
  from the targets. `sw-setup` and its rows reflect the new `agents` command.

## [0.1.12] - 2026-09-25

### Changed

- **`sw-discover-tender` runs analysis automatically, in page-order chunks —
  the Analyze step is gone.** Confirming the extraction starts assessment on
  its own, about 15 items at a time in page order, split into groups of ~5
  with an `apply` per group as it lands; re-estimate work joins the same
  chunking. Every Configuration, Extension, ISV or Custom item now needs a
  proposal with a numeric `pdSaved`, or a `noProposal` reason — `apply`
  refuses otherwise. `SKILL.md`, `reference/procedure.md`,
  `reference/editor-session.md` and `reference/agent-briefs.md` describe the
  new flow; `agents/sw-shopware-architect.md` and its adapters carry the
  `noProposal` requirement.
- **The working document's Effort column is now Estimation** — column header
  and order change only (client inputs ID · Prio · Requirement first, then
  the working fields); the report JSON key stays `effort`. An older-order or
  `Effort`-headed document is read the same way and rewritten on its next
  write. `reference/analysis-template.md`, `reference/estimation-model.md`,
  `reference/response-rules.md`, `reference/coverage-mapping.md` and
  `reference/client-question-rules.md` updated.

## [0.1.11] - 2026-09-21

### Changed

- **Environment repair lives in `sw-setup` alone.** The other skills no longer
  repair the setup themselves; they carry only lean preconditions and defer to
  `sw-setup` for the fix.
- **A tech spec is rendered before the editor opens**, so the page shows the
  document rather than opening onto an unrendered one.

## [0.1.10] - 2026-09-20

### Changed

- **The design skills follow the Specs Editor's split of PRD and tech-spec
  workflows.** `sw-design-requirements` and `sw-design-solution` (their
  `SKILL.md`, editor-mode, editor-gate, readiness and pre-check references) and
  `README.md` now describe one session per document, with `--doc` naming the
  document, and a feature's PRD and spec as two independent sessions.

## [0.1.9] - 2026-09-19

### Changed

- `README.md` names `sw-setup` as part of the installation flow. Documentation only.

## [0.1.8] - 2026-09-19

### Changed

- **The lock file moved to `var/sw-ai-sdk/harness.lock.json`, and the
  `.gitignore` line is gone with it.** A Shopware project ignores the whole of
  `var/` through the `shopware/core` Flex recipe (`/var/*`, with a single
  `!/var/.htaccess` negation) and already keeps its machine-local state there
  — `var/cache`, `var/log` — so the installer no longer creates a directory in
  the repository root and no longer writes to `.gitignore` at all. A root with
  no `var/` (`--scope user` under $HOME, or a checkout that is not a Shopware
  project) keeps `.sw-ai-sdk/` and its managed line, unchanged. Nothing here
  reads a path outside the install root, on any platform.
  **Migration is automatic and lossless:** a lock still at the old path is
  read, rewritten to the new one, and the old file, its directory and the
  managed `.gitignore` block are removed. Declined rules, recorded agents and
  file hashes all survive, so the first run after upgrading reinstalls nothing
  — it reports `migrated[]` in `--json` and one line in the human summary.
  `lock_file` in every result body now carries the resolved path; anything
  that hard-coded `.sw-ai-sdk/` should read that key instead.

### Removed

- **BREAKING: the "extra component" mechanism is gone.** The CLI no longer
  detects, installs, updates or removes the two optional visual editors
  (Specs Editor, Tender Discovery Tool); each package installs its own skill,
  orchestrated by the `sw-setup` skill. Removed with it: the
  `extra_components[]` key from `status --json`, the `--no-extra-components`
  flag on `install`/`plan`/`apply`, the `skipped` field from `plan`'s and
  `apply`'s `summary` (nothing else could produce that state), the
  `skill-copy` action kind, and the "Optional extra components" section of
  `guide`. Anything reading `extra_components[]` or counting `summary.skipped`
  must stop.
  **Why:** the mechanism had never once worked. It spawned `npx --no-install
  <pkg>@<pin> install-skill --print` and required stdout to begin with `---`,
  but both editors document a `source:`/`next_step:` preamble before the skill
  document, so the check could never pass and neither skill was ever installed.
  `--no-install` also suppresses installing but not resolving, so every
  `status`, `plan` and `apply` issued a real request to the npm registry —
  `status` was never offline-safe, contrary to what the module claimed.
- The two editors are now invoked as `@latest` everywhere, including in the
  `allowed-tools` permission grants of `sw-design-requirements`,
  `sw-design-solution` and `sw-discover-tender`, which still named an exact
  version and would therefore have denied the calls. The `@latest` check now
  guards `allowed-tools` lines as well as prose.

### Added

- `status --json` reports `skills_dir` per agent — the directory that agent
  actually reads skills from, and the `--target` `sw-setup` hands to an
  editor package's own `install-skill`/`uninstall-skill`.

## [0.1.7] - 2026-09-19

### Changed

- **BREAKING: `install`, `status`, `plan` and `uninstall` print a human
  summary, not JSON.** Typing `install` and getting several hundred lines of
  JSON made success unreadable; the result object is now rendered for a
  person on stdout — what changed, grouped by coding agent, and the restart
  each one needs. A run with nothing to do is one line. Conflicts, drift and
  manual steps are never collapsed: each names its file and its remedy, and
  an agent this project has not installed is never named at all. Pass
  `--json` for the previous object, unchanged apart from the key rename
  below, and `--verbose` for the per-file detail alongside the summary.
  **Every skill, script or agent parsing this output must add `--json`.**
- **BREAKING: `--host` is now `--agent`, with no alias.** `--host` is
  rejected as an unknown option (exit 2, with runnable `--agent` help), the
  `hosts` key in every result body is now `agents`, and the lock file records
  `agents`. A lock written by an earlier version under `hosts` is still read
  and is rewritten as `agents` on the next run, so an existing install keeps
  its recorded selection. Consistent with the earlier
  `--no-companions` -> `--no-extra-components` break.
  **WARNING — the lock migration is one-way:** writing `agents` drops the
  legacy `hosts` key, so after any run of this version an older pinned CLI
  (`npx …@0.1.6`) exits 2 in that repository with "no --host given, this
  repository has no recorded install". Verified against the published 0.1.6
  tarball.
- `install` invoked with a bad flag now reports `install`, not `apply`, in
  its usage help.

### Fixed

- `status` no longer labels a conflict as "edited since install". Its
  `drift[]` entries now carry the action's `state`, and the human renderer
  titles conflicts as conflicts.

## [0.1.6] - 2026-09-18

### Changed

- `README.md` only (commit subject: "Test"). No code change.

## [0.1.5] - 2026-09-17

### Fixed

- **`install`/`apply` no longer write into every detected host when
  `--host` is omitted.** They now resolve which host(s) to use in order:
  `--host` if given; else the hosts a lock file already records; else an
  interactive picker when a terminal is attached; else exit 2 naming the
  four `install --host <h>` commands as `help`, instead of silently
  defaulting to Claude Code, Codex, Copilot *and* Cursor. `status` and
  `uninstall` keep covering every host by default, and `plan` previews all
  four and says so when nothing was selected.

## [0.1.4] - 2026-09-17

### Added

- **`sw-setup` gained a twelfth readiness row, "Package updates".** It checks
  whether the harness, the Specs Editor and the Tender Discovery Tool are at
  their target versions (the harness at npm's latest, each editor at its own
  `extra_components[].version` pin, never npm's latest) via three
  `npm view` lookups, each with a 10-second timeout — a failed or timed-out
  lookup reports "could not check" rather than failing the row. Folds into
  step 3's single question; never blocks readiness. The KB MCP keeps its
  existing row (registered as `@latest`, nothing to update).

## [0.1.3] - 2026-09-17

### Changed

- **The `vendor/` row now names the specific missing file when unticked.**
  `sw-setup`'s printed line says which of `vendor/shopware/core`,
  `composer.lock` or `vendor/bin/phpunit` is missing instead of just marking
  the row unticked, so a `--no-dev` vendor tree (which has the first two but
  not `vendor/bin/phpunit`) is diagnosable at a glance. Same fix as before,
  `composer install --no-interaction`, offered the same way.
- **The update documentation now covers every component.** `README.md`'s
  **Keep up to date** section became **Keeping it up to date** and says how
  each of the three parts updates on its own schedule: this package through
  `install`, the MCP servers by themselves (they are registered as `@latest`,
  so a host fetches the newest build when it next starts one), and the Specs
  Editor and Tender Discovery Tool through their own `npm i -D` line followed
  by a re-run of `install`. The section also moved below Install's own
  subsections, which it had been separating from their heading.
- **The two extra components are now named individually, with the exact
  pinned `npm i -D` command for each**, in both `README.md`'s new **The
  optional editors** subsection and `guide`'s output — replacing the earlier
  `<package>@<version>` placeholder — because the probe accepts only the
  exact version `EXTRA_COMPONENTS` pins and skips the skill for anything else,
  including `@latest`.
- **Breaking: the "companion" terminology is renamed to "extra component".**
  The CLI flag `--no-companions` is now `--no-extra-components`, and the
  `status` JSON output key `companions` is now `extra_components`. Anything
  scripting against `0.1.2` or earlier that reads `companions` or passes
  `--no-companions` must update to the new names — there is no backwards-
  compatible alias.
- **`sw-storefront-developer`'s locate proofs now check for deprecated
  forwarder files and `feature()` branches, and read the active theme's
  `views` chain.** Proof 1 rejects a template whose header names it a removed
  forwarder; proof 2 notes the `feature()` branch a block sits in; proof 3
  also greps the theme's `theme.json` `views` order. The chain order and
  where an override belongs are now deferred to the storefront guideline's
  expert template-inheritance and override-placement sections instead of
  being restated in the agent body.

## [0.1.2] - 2026-09-16

### Changed

- **Install/update instructions now anchor to `@latest`.** Every `npx`
  invocation of this package in `README.md`, `sw-setup`'s `SKILL.md` and
  `reference/rows.md` uses `@execuro-sw-ecosystem/sw-ecosystem-agentic-harness@latest`
  instead of a bare package name or a frozen version — a bare invocation can
  resolve to a stale copy already in the `npx` cache or `node_modules`. Added
  a **Keep up to date** section to `README.md` and a **Keeping it current**
  section to `guide`'s output.

## [0.1.1] - 2026-09-16

### Added

- **An `install` command** — `apply --yes` under a friendlier one-step name.
  Typing the verb is the consent, so it never prompts and needs no `--yes`; the
  scriptable `apply --yes` is unchanged and stays what skills and CI call.

### Fixed

- CI and the GitHub Pages setup for the plugin marketplace.

## [0.1.0] - 2026-09-16

### Added

- **An npm package with an installer CLI** — `bin/cli.mjs` plus `lib/`,
  published as `@execuro-sw-ecosystem/sw-ecosystem-agentic-harness` with the bin
  `sw-ecosystem-agentic-harness`. Commands `status`, `plan`, `apply`,
  `uninstall` and `guide`, each printing one JSON object with a mandatory
  `next_step`; `exit 2` on a usage error with a `help` array of runnable
  commands. Zero runtime dependencies, no install hooks.
- **Installs into all four hosts** — Claude Code, OpenAI Codex, GitHub Copilot
  and Cursor, each into its own native discovery directories, with the MCP
  servers written in each host's own format.
- `copilot/agents/*.agent.md` — Copilot adapters generated by
  `scripts/gen-copilot-agents.mjs`, with Claude tool names mapped through
  Copilot's alias table. An unknown tool name fails the build rather than
  disappearing.
- `content/AGENTS.md` — generated from the shipped skills and agents by
  `scripts/gen-agents-md.mjs`. Codex, Copilot and Cursor read it from the
  installed tree, and Codex never reads `CLAUDE.md`.
- `scripts/frontmatter.mjs` — the frontmatter reader shared by all three
  generators.
- `scripts/check-pack.mjs` — fails when the tarball would carry anything outside
  the `files` allow-list, or when a lifecycle script is declared.
- `.github/workflows/release.yml` — OIDC trusted publishing with
  `--provenance`, gated on the generators, the tests, the pack check and the
  licence metadata.
- A full `node --test` suite, zero dependencies, covering the whole risk
  surface the compatibility guide names: install idempotency asserted on
  **mtimes**, malformed and JSONC configs, the uninstall round trip, Windows
  command wrapping and POSIX lock keys, and per-host error aggregation.
- The remaining `sw-*` skills — `sw-setup`, `sw-discover-tender`,
  `sw-design-requirements`, `sw-design-solution` — so the package now ships
  all **10** skills and **7** sub-agents. The Specs Editor's own skill ships
  inside its own package, not here.

### Changed

- **`sw-setup` is now a stub skill.** It runs the CLI's `status`, renders the
  table, asks its one question and runs `apply --yes`. It never writes a host
  file and no longer carries the rule list — the CLI is the single source of
  truth for what gets installed.
- **Every `SKILL.md` is under 8 KB**, Codex's effective cap, enforced by a test.
  `sw-discover-tender` (27.5 KB), `sw-design-solution` (17.8 KB) and
  `sw-design-requirements` (12.7 KB) were reorganised into `reference/` router
  files — reorganised, not compressed: each split was audited line-by-line
  against its pre-split copy.
- **No Claude-only construct is left anywhere.** All `${CLAUDE_SKILL_DIR}`,
  `$ARGUMENTS`, `SendMessage`, `subagent_type` and literal `.claude/…` paths are
  gone, and every `AskUserQuestion` in prose now names the capability with both
  hosts as an aside.
- `mcp.json` is now the portable Agent Plugins 1.0 form — it carries the
  `$schema` and a `type: "stdio"` per server, and is no longer a copy of
  Claude Code's `.mcp.json`. They are different formats.
- `README.md` documents the installer rather than a marketplace install.

### Removed

- `extensions.com.openai.codex` from the root `plugin.json`. No Codex manifest
  struct has an `agents` field, so the declaration was a no-op.
- The "carries no executables" claim from both plugin descriptions. The package
  now carries exactly one: the installer.

### Notes

- Distribution is the installer, not a plugin marketplace. The plugin
  manifests are kept valid in CI although nothing reads them today.
- The `ShopwareDevKnowledgeBase` and `playwright` MCP registrations both track
  `@latest`; every other pinned thing in this package is pinned exactly.

## Editor history

Entries from before the Specs Editor and the Tender Discovery Tool shipped inside this package. Their version numbers are their own, not the harness version.

## Specs Editor (`sw-specs-editor`)

### [0.1.5] - 2026-12-09

#### Fixed

- Keep the editor's next step, confidence and readiness in line with the console.
- Keep the agent present while a batch is running.
- Judge agent presence by a heartbeat on its process.
- Resolve the temp project root in the test helper.

### [0.1.4] - 2026-11-30

#### Added

- **A phase band in every session.** Under the header the page shows the three phases
  of the process (Design requirements, Design solution, Implement) with "Phase N of 3"
  and the confidence percentage on the current phase. A phase is complete when the
  design skill wrote its ready status; implementation is only "Next" or "Started"
  (an AC tagged `[done]` or `[partly]`, or a `-verification.md` file).
- **A hand-off banner for a ready spec.** A spec at `Ready for implementation` with
  implementation not started shows a green banner with a copyable
  `sw-implement-feature <spec path>`.
- **`status` prints a `phase:` line**, also when no server is running.
- **`sw-specs-editor overview [--json] [--root <path>]`** lists every feature in
  `specs/` with its three phases and the next command. Read-only; ADR and
  verification files are ignored; an unreadable file becomes a row, not a failure.

#### Changed

- **Each batch runs in a fresh sub-agent.** The session loop now only polls and
  dispatches: every batch goes to a new sub-agent that runs the design skill and
  returns one line. The loop's context no longer grows with each batch (measured
  +3.5k tokens per batch instead of +25k to 45k), so a long session costs less
  and does not reach compaction.
  The batch goes to the `sw-editor-batch` agent type when it is installed (it
  ships with the agentic harness, a lean agent that starts from a smaller
  context), otherwise to a general-purpose sub-agent.

#### Fixed

- **Agent presence is a heartbeat on the agent's process, not a guess on silence.**
  During a run the session loop waits on its sub-agent and cannot poll, so after
  `--agent-timeout` (120 s) without a progress line a working agent was reported gone and
  Send warned that notes would only be queued; and an agent killed from the console was
  noticed only after the same 120 s. Every `poll` now sends its process chain; the server
  finds the agent's host process from it and checks it every 5 s. A live agent stays
  connected however long it thinks; a dead one is reported within about 10 s, with Abort
  run offered at once. A live session whose loop stopped polling shows as "agent loop
  stopped". Without `ps` (Windows) the old poll-based rule applies, stretched to 15 min
  during a run.
- **Send no longer warns while the agent is working**: the notes queue behind the run.

### [0.1.3] - 2026-09-21

#### Added

- **The batch says which questions still carry no recommendation.** Every batch now
  carries `questions: {open, unadvised}`. `unadvised` lists the question ids with no
  `(recommended)` option backed by an agent note, minus the ones the user raised
  themselves (`  - [user] …`). Until now the only questions an agent saw were the ones
  the user happened to click, so a question born without advice stayed that way until
  the user asked for it by hand. `status` prints the same as a `questions:` line, the
  model carries it as `meta.unadvised`, and the page marks those cards **advice pending**.

#### Changed

- **An ADR or readiness question lists its options one per row.** `[adr]` and `[gate]`
  questions laid their options out side by side, so two short ones sat in half-width
  boxes and a third wrapped onto a ragged second row - a different shape from every
  other question on the page, for no reason beyond the options usually being short.
  They now use the same single-column list as the rest; only the slightly heavier
  option text still marks them out.

- **A spec AC's parts read top-to-bottom instead of in two columns.** `Depends on`,
  `Decision`, `Implementation plan (TDD order)` and `Tests` put the label in a narrow
  left column and the content in a right one, which suits `Depends on: none` and
  nothing else: a numbered TDD plan or a list of test files was squeezed into the
  remaining width. The label is now a sub-header on its own line with its content
  full-width below it. Presentation only - the model, block ids, status tags and note
  anchoring are unchanged.

#### Fixed

- **A session you have not opened yet waits ten minutes, not one.** The heartbeat
  clock started when the server booted, so the 60 s `--grace` window was already
  running before anyone had the URL: reach the browser a minute late and the
  session was gone. That number answers "the tab that was here has gone away",
  which is not the same question as "nobody has arrived yet". Until the first
  heartbeat ever arrives the grace is at least 600 s; from that beat on `--grace`
  applies exactly as before, and an explicit `--grace` longer than 600 s is never
  shortened by it.

- **A run can no longer drop a question's advice unnoticed.** The pre-run snapshot now
  records each question's `(recommended)` mark and its agent-note lines, and the repair
  pass puts back whatever the run lost, reporting it in the chat like any other repair.
  The notes are also part of the question's hash, so losing them reads as a change
  instead of the no-op it used to be for the diff and the page's highlighting.
- **Ticking the ✎ own answer no longer re-attributes agent notes.** The `- [x] ✎ …`
  line was inserted straight after the last option, i.e. between that option and its
  indented notes; on the next parse those notes lost their option and the page showed
  them on the recommended one instead. It now goes below the notes.
- **The legacy question-table conversion keeps each note's stance.** `[pm] Recommends A:
  …` used to come out as `[pm] …`, losing the verb the page italicises.

### [0.1.2] - 2026-09-20

#### Changed

- **BREAKING — a session now edits one document, not a pair.** `start --doc <path>`
  infers the mode from the filename (`…-spec.md` opens a tech-spec session,
  anything else a PRD session) and the session knows exactly one editable
  document. State moves from `specs/.editor/<slug>/` to
  `specs/.editor/<slug>-prd/` or `<slug>-spec/`, so a PRD and its tech spec are
  independent sessions — own chat log, queue, batch id space and port — and both
  can run at once. The tab bar is gone; the header names the one document.

  This is what the change is for. One chat log, one queue and one batch id space
  used to cover both documents, and a batch carried `touched`, so a session
  opened by `sw-design-requirements` could be handed a spec batch and dispatch
  `sw-design-solution` out of it — a different document with different rules —
  while both runs wrote into the same history.

  The sibling is not lost: it is handed to the agent read-only as
  `reference.path` in the batch, for context and reconciliation. The page is told
  only that it exists and where, never its content.

  Breaking in the same change: the batch JSON is flat (`doc`, `path`, `pathRel`,
  `notes`, `chat`, `reference`), with `touched`, `docs.<doc>`, `chatDoc`,
  `createSpec`, `paths` and `pathsRel` gone; `emit --doc` takes a document path
  rather than `prd`/`spec` (the literal is still accepted and ignored, so a skill
  pinned to an older CLI degrades instead of failing); `batch --kind spec` is
  refused with the command that replaces it; `POST /api/status`, `/api/answer`
  and `/api/diagram` answer **400** for a `doc` naming the other document instead
  of silently coercing it to `prd`; and a diagram's SVG fallback now lives in its
  own document's session folder.

  An existing `specs/.editor/<slug>/` folder is not migrated. Its chat log
  interleaves both documents and its `system` lines name neither, so a filtered
  history would read as fact without being one — worse than none, because the
  agent reads it as context. `start` closes any server still behind it, renames
  it to `specs/.editor/<slug>.pre-split/` and says so in the new session's chat.
  It is gitignored scratch; nothing is lost.

#### Removed

- **`createSpec`** — the batch field, the page's *Create tech spec* button and the
  dispatch case behind them. A PRD that reaches `Ready for specification` now
  shows a banner naming `sw-design-solution <prd path> --editor`, which the user
  runs themselves; `sw-design-solution --editor` given a PRD path resolves to the
  spec path and creates it from its template when it does not exist yet.

#### Added

- **Clear cache** in the Agent panel head, and `POST /api/cache/clear` behind it. A
  session inherits the previous one's chat log - which the agent reads as its run
  context - and any batch left pending in `queue.json`, which the next poll is handed.
  A stray instruction therefore keeps re-running on every start. Clearing aborts an
  open run, empties the queue and `batches/`, truncates the chat and resets the batch
  counter. The documents, the unsent notes and the deferred page writes stay as they are.

- **Abort run** on the page, and `POST /api/run/abort` behind it. A batch is
  delivered under a lease: the documents stay locked until the agent replies, and
  the server deliberately never times a run out, because killing a long one would
  be worse. When the agent is gone for good - the session was interrupted, the
  worker died - nothing was ever going to send that reply and every page write
  piled up behind it. Aborting finishes the run, unlocks the documents and applies
  what was queued; edits the agent already wrote are kept.

#### Changed

- The Queued list's **Clear** button only appears when something is queued.

- The Abort control no longer appears after two minutes of silence. Presence (the
  header dot) and run silence are now separate: a run is called quiet only after
  15 minutes of no progress, and a progress line clears it again. A
  normal run takes five to ten minutes and says nothing between steps, so the old
  threshold flagged healthy runs. The chat line and the banner say the agent may
  still be working and that aborting is for a session that was closed or
  interrupted.

- A batch of nothing but question answers or chat is handled without spawning the
  product-manager, architect or QA agents. Answering a question was costing a full
  analysis wave while the user watched the page.

- Progress lines are kept few and short - one line per phase, no per-tool
  narration. They are the page's only sign of life while a helper agent runs, so
  they still bracket every spawn; they are just no longer a running commentary.

- The disconnect banner no longer contradicts the header. While a run is open the
  page says "agent working" and offers **Abort run** instead of telling the user
  to re-run a skill that is already running.

- The chat no longer repeats the session banner of every past run. Older
  `session started/resumed/closed` lines collapse into a single muted
  **previous session** divider at each boundary; only the current session's
  line is shown. The conversation itself still loads in full, and `chat.jsonl`
  keeps every line for the agent's context.

- The page's separate **Notes** panel is gone. Unsent items now collect in a
  collapsible **Queued (n)** accordion at the top of the chat panel, under the
  `Agent` header, so the agent chat fills the whole side column. Each row carries the document badge, the
  block reference and an ✕ that drops it before sending (dropping a question
  answer un-ticks it in the markdown again); **Clear** empties the queue. The
  single **Send (n)** button in the chat row ships the queue with whatever is in
  the box, and a sent batch stays in the transcript as a collapsed **Sent (n)**
  entry above the reply. The `+ free note` button is gone — the chat box is the
  free note.

#### Fixed

- Sending a batch now clears the stored unsent notes, so a page reload (or a
  second tab) no longer resurrects items that were already sent.

- A question's agent-note popover no longer runs off the left edge of the
  document pane. The icon in front of a question's title sits at the pane's left
  edge, while the popover was anchored to grow leftwards from it, and the pane
  clips horizontally — so the note was cut off rather than merely scrolled away.
  It now opens rightwards there, and any popover wider than the pane, or pushed
  past either edge, is shifted and narrowed back inside it.

#### Added

- `sw-specs-editor uninstall-skill [--target <dir>] [--root <path>]` — removes
  the one `SKILL.md` `install-skill` wrote, and the `sw-specs-editor/` directory
  once it is empty. A copy the host has edited is kept and reported, never
  deleted; an absent file is `changed: false`, not an error. The two commands
  resolve their target identically, so they are exact opposites.

### [0.1.1] - 2026-09-19

#### Fixed

- A filesystem watch error (for example `EMFILE` under file-descriptor
  pressure) no longer crashes the server process: the dead watcher is dropped,
  the page is told that edits made outside it are not picked up, and the watch
  is retried three times with a short backoff before it gives up.

#### Added

- First packaged release. Previously an internal tool inside a Shopware
  agentic harness; now a standalone repository and npm package.
- `skills/sw-specs-editor/SKILL.md` — the stub skill, shipped in the package and
  installed into a host by `sw-specs-editor install-skill`.
- `lib/paths.mjs` — project-root resolution by walk-up from the document, so the
  CLI no longer depends on the caller's working directory.
- MIT `LICENSE`, `THIRD-PARTY-NOTICES.md`, consumer `README.md`.
- Tag-driven release: pushing `v<version>` publishes to npm from GitHub Actions
  with `--provenance`, authenticated by OIDC trusted publishing. No npm token
  is stored in this repository.
- `scripts/check-version.mjs` — refuses a release whose shipped skill pins a
  different CLI version than `package.json` declares.

## Tender Discovery Tool (`sw-tender-discovery-tool`)

### [0.2.2] - 2026-12-09

#### Fixed

- **The page no longer says "agent not connected" while a batch is being worked on.**
  During a run the skill loop waits on its subagent and cannot poll, so after
  `--agent-timeout` (180 s) without a progress line the agent was reported gone, the
  chat logged "agent disconnected during run" and Send warned that notes would only be
  queued. A run in flight now keeps the agent present up to 15 min of silence; past
  that, the page reports it gone and offers Abort run, as before. Send no longer warns
  while a run is active: the notes queue behind it and go out next.

### [0.2.1] - 2026-10-12

#### Changed

- **Answering a client question queues the answer.** Picking an option adds one `decision` entry (`action: answer`) to the Queued (n) block, counted in `Send (n)`; the card shows "✓ answer queued" with an undo, updates in place (no scroll jump, no reload) and keeps the selection across a reload. The runtime applies it with the other queued decisions on Send; an answer that fails is logged and posted to the chat.

- **The partner profile lives in `var/`.** `var/sw-ai-sdk/tender/partner-profile.md` under the project root — one profile per checkout, shared by every tender, gitignored through Shopware's `/var/*` — instead of `specs/rfp-partner-profile.md`, which a tracked copy could clobber. An old `specs/` file is still read (`GET /api/profile` says `legacy: true`) until the next save writes the new location; `GET /api/profile` returns `path`, and the wizard shows it.

- **Analyze chunks hold up to 45 items** (was about 15).

#### Fixed

- **No re-queue loop.** A `*` re-estimate mark now walks the document
  (items already written since the mark are skipped) and clears; a `reopened`
  item applied unchanged is not queued again until the operator changes it or
  a per-item mark names it.
- **No duplicate client questions.** `apply` reuses an existing CQ with the
  same normalised text and an overlapping item set, unions item ids into it,
  appends an item reported `blockedBy` an existing CQ, and never re-blocks an
  item on an answered one.

#### Added

- **The running batch is marked in the chat.** Each batch bubble shows its live
  state from the run and the queue: `working` (pulsing dot, stage, elapsed
  time), `queued`, `done` or `aborted`; the working bubble is highlighted. The
  `run` event and `info().run` carry `startedAt`. The `export` batch now has
  its label.

### [0.2.0] - 2026-09-25

#### Fixed

- **Confirm saves at once during an analysis run.** `confirm`, `unconfirm` and
  the direct `proposalAccept`/`proposalReject` writes now apply immediately
  (200) even while a run holds the lock, instead of queuing (202) and leaving
  the row unconfirmed until the run ends; the agent's `apply` sees the row as
  confirmed and reopens it only on a real content change. Other direct writes
  stay queued. A queued write dropped at the end of a run now emits a
  `progress` event naming the row. The page no longer reloads after a 202
  (toast "queued") and keeps its scroll position on confirm/unconfirm.

#### Changed

- **Accept/reject suggestions queue instead of applying instantly.** The
  suggestion chip's Accept/Reject buttons ("Accept all on this tab" too) no
  longer call `/api/proposal/:id/accept|reject` from the page: each queues a
  `decision` entry alongside notes (one per proposal; clicking the other
  action replaces it, clicking the same action again undoes it), shown as
  "✓ accept queued"/"✗ reject queued" with an undo (↺) on the chip itself and
  listed in the Queued panel ("Accept P-3 · GEN-04 · −2 PD"). `Send (n)`
  counts decisions with notes; the queue also sends itself once queued
  decisions exceed 15 (never while a run holds the lock — sent right after).
  `POST /api/batch {kind:'notes'}` applies every queued `decision` first,
  through the same `ops.accept`/`ops.reject` the direct endpoints use, as one
  write and one reload, before any remaining notes/chat reach the agent — a
  decisions-only batch never reaches the agent at all, and the reestimate/
  analyze it may unblock runs once instead of once per decision. The direct
  `/api/proposal/:id/accept|reject` endpoints are unchanged, for the CLI and
  agents.
- **No more table jump on accept/reject, or any other document refresh.**
  `renderDoc`/`renderArea` save `window.scrollY` and every `.grid-wrap`'s
  scroll position before a rebuild and restore them after, keyed to the
  active tab.
- **The Requirement cell shows up to 20 lines before clamping**, was 2; a
  "More"/"Less" link appears below it only when the text overflows that
  clamp, toggling the same expand/collapse the row click already used.

#### Added

- **`unconfirm` — take back a confirmation.** `confirm|unconfirm <doc> <id>...`
  (CLI), `POST /api/unconfirm` (`{ids}`, queued under the lock like `confirm`),
  and a click on the confirmed row's tick (now a solid green button, tooltip
  "Confirmed — click to unconfirm", no dialog) all reverse a confirm: the item
  goes back to `reopened` — the same status any other reopen uses, so it
  counts as dirty/unconfirmed in readiness, the filters and the totals — and
  References gets `reopened <date>: unconfirmed by operator`. Refuses an id
  that isn't confirmed; Client Response, Assumptions, Effort and Internal note
  are untouched.

#### Changed

- **Intake confirms itself — no extraction review step.** `intake` now sets
  `intake: confirmed` on its own and queues the first `analyze` chunk right
  away; there is no operator confirmation gate before analysis starts. Move,
  skip and restore work at any time through a queued row note, not only
  during review — skipping a confirmed item is refused with reason
  "unconfirm first". The page's Confirm extraction button and review-only
  gating are gone; the Overview banner now shows Not-taken rows and unused
  sheets whenever they exist, independent of intake state. `intake-confirm`
  stays only to confirm an old document still at `intake: review` (or reports
  "already confirmed"); opening a session on such a document confirms it and
  queues analyze itself, so no document is left stuck in review.
- **Automatic, progressive analysis — no Analyze button.** Confirming the
  extraction (the page's Confirm extraction, or the CLI's `intake-confirm`)
  now queues the first `analyze` chunk itself; the next chunk is queued as
  soon as the previous one finishes, until nothing is left, so the operator
  never has to click Analyze or run `batch --kind analyze` by hand (IN-3,
  IN-11). Each chunk assesses up to ~15 items in page order (§4's own tab/
  topic/client order) and its `items` list is now part of the batch payload
  (`/api/batch`, `/api/next`, `poll`'s output); the CLI/API still accepts an
  explicit `items` list or computes one when none is sent. Between chunks the
  document is unlocked, so an operator's Accept, Reject or Confirm click
  during a chunk lands before the next one is decided. The page's Analyze
  button is gone; a header pill shows "Analysing n of N" while a chain runs.
- **1-3 scope-locking proposals required for non-OOTB coverage (AQ-2).**
  `apply` now refuses a report item scored Configuration, Extension, ISV or
  Custom unless it carries 1-3 proposals, each with a numeric `pdSaved`
  greater than 0 and no greater than the item's own effort, or a `noProposal`
  reason — accepted only when the item's already-accepted assumptions already
  cover it; OOTB and `—` stay exempt.
- **Accepting a proposal lowers effort at once.** `accept` on a numeric-PD
  item now subtracts the proposal's `pdSaved` from its Effort immediately
  (floored at the profile's XS calibration point, or 0.25 with no profile),
  recording `was <old>` in References; a T-shirt size is left for the next
  re-estimate to refine. A global accept still only marks items for
  re-estimate.
- **§4 column order: client inputs, then working fields.** The scope-item
  header/columns become `ID · Prio · Requirement · Requirement Coverage ·
  Confidence · Estimation · Client Response · Assumptions · Internal note ·
  References · Status` — `Requirement` moves next to `Prio`, and `Effort` is
  relabelled `Estimation` everywhere user-facing (page grid, filter, the run
  report's `estimation_by_priority` line, the tool's own exported workbook).
  The report JSON key stays `effort`. `lib/parse.mjs` still reads a document
  written in the pre-rename header/order; every renderer always writes the
  new one, so an old document migrates on its next write.

#### Changed

- **Working-document format.** `specs/rfp-NNNN-slug-analysis.md` moves to a new
  eight-section grammar (`Context, Totals, Global assumptions and exclusions,
  Scope items, Questions, Integrations, Glossary, Log`) with a fixed
  §4 scope-item header, six Requirement Coverage values (`OOTB · Configuration
  · Extension · ISV · Custom · —`), a two-regime Effort cell (T-shirt or
  partner-profile PD) and a `Status` cell (`queued · estimated ·
  blocked CQ-n · failed · confirmed YYYY-MM-DD · reopened`). Files written in
  the previous grammar are not read by this version.
- **Agentic extraction into the tool's own tabs, replacing the mapping
  wizard.** There is no more client-sheet mirror and no mapping screen: an
  agent (`sw-tender-editor`'s `extract` job) reads the import digest (xlsx/csv)
  or the source itself (PDF) and produces an extraction JSON, which
  `intake <doc> --source <file> --extraction <json>` turns into §4's three
  fixed tabs — `Functional`, `Non-functional`, `Project & services` — grouped
  by topic. The operator reviews that extraction once on the page (an
  `intake: review` frontmatter flag gates `analyze` until they run
  `intake-confirm <doc>`), moving an item to another tab/topic (`move`),
  skipping one with a reason (`skip`) or restoring it (`restore`); a `notes`
  batch queued during review re-runs the extraction instead. §1 gains a
  **Project information** table (18 fixed rows, e.g. business model, markets,
  Shopware version) — its Values are the client's or operator's own facts,
  kept verbatim, amounts included; no money check applies to them anywhere
  (intake, `info`, `check`, export) — and a **Not taken from the source**
  table for skipped rows. A platform/hosting/PSP/CMP recommendation lives in
  its scope item's Client Response, and the Shopware target lives in Project
  information. For an xlsx source, `intake` writes a committed fit-back map
  (`<srcdir>/<base>/import-map.json`, replacing the gitignored `rows.json`)
  that `export` uses to write each confirmed item back into the client's own
  sheet and row; a CSV or PDF source still gets its own built workbook.
  `import --map`/`--accept-proposed`, the per-table CSVs and the
  `/api/import/map`/`/api/import/confirm` routes are gone.
- **Requirement Coverage → client token (RC-4) moves from intake to export.**
  A new `tokens <doc> --suggest | --file <json>` command decides the
  six-value map per requirements table agentically, right before `export` —
  `--suggest` prints each table's recorded tokens/legend plus
  `import-map.mjs`'s existing heuristic guess (`guessCoverageTokenMap`,
  unchanged, no longer written into the map at propose time),
  `--file` validates (all six keys, each value one of the table's own
  tokens/legend or free text when it has no token list, never a
  negative-reading token for a value the partner delivers) and writes
  `tokens.coverage` into the confirmed import map. `export`'s surgical xlsx
  path now refuses, listing the tables, until every requirements table with
  a compliance column has a full six-value map; `POST /api/export` queues a
  batch kind **`export`** (also addable via `batch --kind export`) and
  returns 202 `{queued}` instead, when an agent is present. The export
  preview shows the raw Requirement Coverage value, labelled "(client token
  set at export)", until it is mapped. CSV/PDF sources are unchanged — they
  never needed a client token map.
- **Numbered exports.** Every export writes a fresh `<base>-response-v<n>.xlsx`,
  `n` the next free version; an existing file is never overwritten, and an
  explicit `--out` that already exists is refused. Each run appends a §8 Log
  line (`export v<n> · <file> · confirmed <c>/<n> · changed since v<n-1>:
  <k>`) and prints the version and what changed since the last export — the
  items whose export text differs from the previous version's snapshot
  (`specs/.rfp/<slug>/exports.json`), or that are newly confirmed. The same
  set is carried in `GET /api/session`'s `sinceExport`, and the page offers a
  "changed since last export" filter.
- **`cost:` signal.** A scope item's References may carry one `cost:` line —
  set by the architect when a coverage choice carries a cost consequence (a
  licence, a subscription, a paid ISV, a hosting tier) — with no amount (the
  amount check still applies to it; money words do not). It shows as a "cost"
  badge on the item, with the line as its tooltip; it is never exported and
  never reopens the item.
- The page's separate **Notes** panel is gone. **Queued (n)** replaces it — a
  collapsible accordion inside the single **Agent** card (ported from
  sw-specs-editor's 0.1.2), forced open when Annotate mode adds an entry. Each
  row shows a missing-block warning, the clickable block reference or the
  entry's kind for a chat-only entry, the text and a ✕ to drop it; **Clear**
  empties the queue. **Send (n)** ships the queue with whatever is in the chat
  box — chat text alone also sends. The `+ free note` button is gone.
- **The agent panel folds.** The `>` button in the panel head collapses it to
  a slim right-edge rail with a `<` button, a queued-count badge and a
  working dot; `<` reopens it. State persists in `localStorage`
  (`tender-tool:panel`), default open; `]` toggles it from the keyboard. A
  folded panel never reopens itself — the rail is the only signal while a
  reply or progress line arrives.
- Batch kinds are `intake`, `analyze`, `reestimate`, `notes` and `export`
  (the previous `batch`, `reconcile` kinds are gone). Confirming a scope
  item, accepting or rejecting a proposed assumption, answering a client
  question, editing the Client Response or Internal note, writing the
  partner profile and setting a Project information value are runtime
  actions the page and the command line both call directly — none of them
  spawns an agent.
- `status`'s `notes_unsent` field is `queued_unsent` (0.2.0 is unreleased, so
  this is a straight rename, no alias).
- The CSV/PDF export workbook mirrors the working sheet's own tabs in page
  order — `Overview` (regime, totals by priority and by tab, readiness
  counts), `Project information`, the three scope tabs, `Integrations`,
  `Glossary` — instead of a separate `Totals` tab; `Log` and References stay
  unexported. `analyze` is accepted once `intake: confirmed` whenever there
  is queued/reopened or re-estimate work; `force` is only needed for the
  no-work case.
- The chat no longer repeats the session banner of every past run. Older
  `session started/resumed/closed` lines collapse into a single muted
  **previous session** divider at each boundary; only the current session's
  line is shown. The conversation itself still loads in full, and `chat.jsonl`
  keeps every line for the agent's context.
- **Intake starts automatically on open.** `start` on a source with no working
  document yet queues the opening `intake` batch itself, the moment the
  import (or, for a PDF, nothing) has had its chance to run — a reattach or a
  restart never queues a second one, and once an analysis exists nothing is
  queued. `--no-intake` opts out; the page's "Start intake" button stays as
  the fallback either way. While the batch is queued or running, the "No
  working document yet" card replaces the button with a spinner, the run's
  stage and its latest progress line instead.
- **Heartbeat timeout no longer ends the session immediately.** The page going
  quiet (closed tab, reload, laptop sleep) now opens a 10-minute close grace
  (`TENDER_TOOL_CLOSE_GRACE_MS` to override) before the server actually
  shuts down; a heartbeat within the grace resumes the same session, same
  port, lock, queue and chat. `poll` keeps returning `idle` through the
  grace and only reports `closed` once it elapses. An explicit `/api/close`
  (Stop button, `stop`) is unaffected and still closes immediately.

#### Fixed

- The run report's warnings never showed: the chat bubble read `e.warnings`,
  but a reply's warnings are posted as `repairs`.

#### Added

- `intake`, `apply`, `check`, `report`, `confirm`, `accept`, `reject`,
  `assume`, `unassume`, `answer`, `patch` and `profile` commands. `check
  --write` regenerates §2's totals; `report` prints the run report (state,
  confirmed of total, failed, open client questions, not decomposed, low
  confidence, effort by priority with its regime, waiting proposals, what
  changed) and writes `specs/.rfp/<slug>/last-run.json`.
- `specs/.rfp/<slug>/proposals.json` and `reestimate.json` — the assumption
  and re-estimate memory a run reads and writes; never in the working
  document or an export. `specs/rfp-partner-profile.md` — the gitignored
  partner profile that switches the estimation regime from T-shirt to
  person-days.
- `sw-tender-discovery-tool uninstall-skill [--target <dir>] [--root <path>]` —
  removes the one `SKILL.md` `install-skill` wrote, and the
  `sw-tender-discovery-tool/` directory once it is empty. A copy the host has
  edited is kept and reported, never deleted; an absent file is
  `changed: false`, not an error. The two commands resolve their target
  identically, so they are exact opposites.
- The partner profile wizard's two calibration inputs are grouped under an
  "Estimation calibration" heading with an XS anchoring example for the small
  change and an XL one for the big change, so operators enter the same kind
  of figure; "Reusable assets" gets an example list too.

### [0.1.1] - 2026-09-19

#### Fixed

- A filesystem watch error (for example `EMFILE` under file-descriptor
  pressure) no longer crashes the server process: the dead watcher is dropped,
  the page is told that edits made outside it are not picked up, and the watch
  is retried three times with a short backoff before it gives up.

#### Added

- First packaged release. Previously an internal tool inside a Shopware
  agentic harness; now a standalone repository and npm package.
- `skills/sw-tender-discovery-tool/SKILL.md` — the stub skill, shipped in the
  package and installed into a host by
  `sw-tender-discovery-tool install-skill`. The tender *method* stays in the
  harness's own `sw-discover-tender` skill; this one only drives the page.
- `lib/paths.mjs` — project-root resolution by walk-up from the document, so the
  CLI no longer depends on the caller's working directory.
- MIT `LICENSE`, `THIRD-PARTY-NOTICES.md`, consumer `README.md`.
- Tag-driven release: pushing `v<version>` publishes to npm from GitHub Actions
  with `--provenance`, authenticated by OIDC trusted publishing. No npm token
  is stored in this repository.
- `scripts/check-version.mjs` — refuses a release whose shipped skill pins a
  different CLI version than `package.json` declares.
- `test/conformance.test.mjs` — the shared editor-CLI contract, vendored
  byte-for-byte from the sibling package apart from its command list.

#### Fixed

- `poll` printed `batch_file` as a project-relative path. The agent resolves it
  against *its own* working directory, which need not be the one the CLI ran in,
  so a batch polled from a subdirectory named a file that was not there. It is
  now absolute, with `batch_file_rel` alongside it for logs; the batch payload
  gained `root`, `fileAbs`, `contextAbs`, `analysisAbs` and `sourceAbs` twins.
  The relative fields the page reads are unchanged.
- `start` now refuses a document outside the project root with a usage error
  instead of opening a session whose state lands where nothing will look for it.
