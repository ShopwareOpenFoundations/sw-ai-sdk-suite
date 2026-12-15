# Readiness rows

Eleven environment rows. Each: check (read-only), what "ticked" means, the fix
(only run on approval, in this order), and which skills the row blocks when
unticked. Other coding-agent configuration files (`.mcp.json` entries,
`.gitignore` lines, permission grants) are not rows here — the installer CLI
owns them and reports their state in its own `status --json`/`plan --json`
output; see `SKILL.md`.

Every installer-CLI call this skill makes passes `--json`. Without it the CLI
prints a short human summary instead of the object these rows read — that
summary is for the person typing the command, never for a skill parsing it.

## Target agents

Judge every row against the **target agents** only, never against marker
directories. Read `targets`, `detected[]` (`id` + `evidence`) and `candidates`
from the step-1 `status --json`.

- `targets.source` is `lock`: use `targets.agents`. Ask nothing.
- `none` (first install): propose `detected[]` plus the agent this skill runs in.
  - Print one line per proposed agent with its evidence:
    `- [ ] Target agents — proposed: claude-code (CLAUDE.md), codex (running agent)`.
  - The proposal is the yes/no question of step 3. The user may name other agents.
  - Write nothing before the yes. Pass one `--agent <id>` per proposed agent to
    `plan --json` and `apply --yes --json`; `apply` saves them in the lock.
  - Re-run `status --json --agent <id> …` after the apply.
- A later change of mind: `npx -y @shopware-ag/sw-agentic-harness@0.1.20 agents --agent <id> --json`.
The lock is committed, so that change applies to every developer of the project.

An agent whose `state` is `not-targeted` is never printed or acted on. Print
`- [x] Target agents — <ids> (in the lock)` as the first configuration line.

## Harness mode

Claude Code gets the harness from the installer copy or from the plugin; Codex, Copilot and Cursor are always `installer`.

- Read `mode` of the `claude-code` row in `agents[]`; missing → `installer`.
- `installer`: report every row.
- `plugin`: print `- [x] Harness mode — plugin`. Print no Claude Code skill, sub-agent or hook rows from the installer (the plugin carries them); other agents' rows stay.
- **No lock** (`targets.source` is `none`): the skill was loaded by the plugin. The step-3 question offers the project step, which writes the lock, MCP servers, rules and router entry, and no skills, sub-agents or hook:
  `npx -y @shopware-ag/sw-agentic-harness@0.1.20 apply --yes --config-only --agent claude-code --json`
  Skip `plan --json` and print no hook command; list the project step's writes in plain words (lock, MCP servers, permission rules, sandbox setting, router block in `CLAUDE.md`) and print the router text from `entry_files[]` of `status --json`.
- **Version:** compare this skill's own pin (`@shopware-ag/sw-agentic-harness@0.1.20`) with `installed_version`. Equal: `- [x] Harness version — 0.1.20`. Different: `- [ ] Harness version — plugin 0.1.20, lock <installed_version>`, and the step-3 question offers the project step again.
- **Leftover user-level install:** `user_scope_install` not `null` → `- [ ] Leftover user-level install — <version>`. The step-3 question offers
  `npx -y @shopware-ag/sw-agentic-harness@0.1.20 uninstall --scope user --yes --json`
  (the CLI removes it; this skill touches no path under `~`). `null` prints no row.

## Agent entry files and research sub-agent routing

Two configuration rows from `status --json` / `plan --json`. The CLI writes
both; this skill writes nothing.

- **Agent entry files**
  - `[x]` when every `entry_files[]` row has `change: unchanged`: `- [x] Agent entry files — installed (<targets>)`, e.g. `installed (AGENTS.md)`.
  - `- [ ] Agent entry files — yours, not touched (<targets>)` for `conflict`; print its `remedy`; `apply` does not change it.
  - `[ ]` otherwise: `- [ ] Agent entry files — not installed (<targets>)` for `create`/`append`; `- [ ] Agent entry files — outdated (<targets>)` for `update`/`remove`/`drift`.
- **Research sub-agent routing**
  - `[x]` when every `hooks[]` row has `state: unchanged`: `- [x] Research sub-agent routing — installed (<agents>)`, e.g. `installed (claude-code, codex)`.
  - `[ ]` otherwise: `- [ ] Research sub-agent routing — not installed (<agents>)` when a hook is missing; `— outdated (<agents>)` when one differs from the shipped version.

## Codex trust

One notice row, only when `codex_trust` is not `null`. Never print it otherwise.

- `trusted: true`: `- [x] Codex trusts this project — yes`
- `trusted: false`: `- [ ] Codex trusts this project — no`, then the notice: open the project once in Codex and accept the trust prompt.

Notice only. Never ask about it, never write `~/.codex`, never run a fix. Unticked blocks nothing and is not part of the step-3 question.

Labels never show CLI state words (`unchanged`, `create`, `append`, `update`, `drift`); those appear only in the step-3 Entry files table.

Before the step-3 question, when either row is `[ ]`, print in this order:

1. Table from `entry_files[]`:

   | File | Change | Reaches | Why |
   | --- | --- | --- | --- |

   `Change` is `create`, `append`, `update`, `unchanged` or `remove`. `Reaches`
   lists the agents that read the file. `Why` is `reason`.
2. The router: the `body` of an `entry_files[]` row, verbatim, in one fenced block.
3. One line per `hooks[]` row: `file`, `event`, `matcher` (none = every agent
   type), the exact `command`, then `trust_note`. Add the script it runs
   (`script`).
4. One line per `warnings[]` entry.

A `remove` row means a router block sits in a file no selected agent reads
any more. The CLI removes it on `apply`.

## 1. vendor/

- **Check:** `vendor/shopware/core` exists, `composer.lock` exists,
  `vendor/bin/phpunit` exists — file presence only, never a host
  executable-bit check: composer runs inside the container, so the file can
  land `-rw-------` on the host and still run fine inside the container
  (guideline §6.2).
- **Ticked:** all three present; report the `shopware/core` version from
  `composer.lock`.
- **Unticked:** the printed line names the specific missing path(s), not just
  the row — e.g. a tree built `--no-dev` has `vendor/shopware/core` and
  `composer.lock` but no `vendor/bin/phpunit`, so the line reads
  `vendor/ — vendor/bin/phpunit missing (tree built --no-dev)`. This is the
  same row and the same fix below, offered inside step 3's single question
  like any other row.
- **Fix:** `docker compose exec web composer install --no-interaction`
  (guideline §6.1 — "a vendor tree built with `--no-dev` has no
  `vendor/bin/phpunit`"). Runs inside the `web` container; if it is not
  running, stop and report that — sw-setup never starts the stack itself.
- **Blocks:** `sw-design-solution`, `sw-implement-feature`,
  `sw-verify-feature` (and its architecture/code-quality/ac-tests sub-skills).

## 2. Node

- **Check:** `node --version`; parse major and minor.
- **Ticked:** ≥ 20. Warn (do not fail) when < 20.15: the Tender Discovery Tool
  needs `zlib.crc32` for the xlsx write-back, so `export --xlsx` will not run
  below 20.15 while everything else does.
- **Fix:** none — host tool. Report the install advice only: use the
  project's documented Node version manager, or https://nodejs.org/. Never
  install it globally on the user's behalf.
- **Blocks:** the Specs Editor, the Tender Discovery Tool, the KB MCP server
  (the knowledge-base MCP), the acceptance-test project,
  Playwright.

## 3. shopware-cli

- **Check:** `command -v shopware-cli`.
- **Ticked:** present on `PATH`.
- **Fix:** none — host tool. Report the install advice only: Homebrew cask
  `shopware-cli` (verified in `sw-verify-feature-architecture`, step 4).
  Never install it on the user's behalf.
- **Blocks:** `sw-verify-feature-architecture`, `sw-verify-feature-code-quality`
  (static analysis, Twig linters), `sw-implement-feature` (per-AC
  `extension fix`/`extension validate`).

## 4. KB MCP

- **Check:** `mcp__ShopwareDevKnowledgeBase__kb_status` reports the `platform`
  layer as `implemented`. (Whether the `ShopwareDevKnowledgeBase` entry
  exists in `.mcp.json` is installer configuration, not checked here — the
  installer CLI's `status`/`plan` output covers it.)
- **Ticked:** `platform` `implemented`.
- **Fix:** the entry itself is installed by the installer CLI (`apply`), not
  by this skill. The corpus ships already built, inside the
  `@shopware-ag/sw-dev-knowledge-base-mcp` package — nobody
  consuming this package builds one. If `platform` is not `implemented`,
  check the registration first: does `.mcp.json` list the
  `ShopwareDevKnowledgeBase` entry, and is the harness current (it pins the
  `sw-dev-knowledge-base-mcp` version)? The fix is to re-run the installer CLI's `apply --yes`, or bump
  the `sw-dev-knowledge-base-mcp` package to a version that ships the
  corpus — never build one locally.
- **Blocks:** `sw-design-requirements` (stock-behaviour lookup),
  `sw-design-solution` step 0.5/step 3 (KB grep), `sw-product-manager`,
  `sw-shopware-architect`.

## 5. Acceptance-test project

- **Check:** `tests/acceptance/package.json` exists and lists
  `@shopware-ag/acceptance-test-suite` as a dependency;
  `tests/acceptance/playwright.config.ts` exists;
  `tests/acceptance/fixtures/BaseTestFile.ts` exists.
- **Ticked:** all three present.
- **Fix (guideline §3.7, host, once):**
  ```bash
  mkdir -p tests/acceptance && cd tests/acceptance
  npm init -y && npm pkg set type=module
  npm install -D @playwright/test @shopware-ag/acceptance-test-suite dotenv
  ```
  then write `playwright.config.ts` and `fixtures/BaseTestFile.ts` from the
  templates quoted in guideline §3.7 verbatim (do not paraphrase — Playwright
  fails on a malformed config). Needs the Node row ticked.
- **Blocks:** `sw-implement-feature` (e2e authoring by `sw-qa-engineer`),
  `sw-verify-feature-ac-tests` (Playwright execution).

## 6. Playwright browsers

- **Check:** Chromium for the Playwright version in
  `tests/acceptance/package.json`, on the host and in the web container, in
  `$PLAYWRIGHT_BROWSERS_PATH`, `~/Library/Caches/ms-playwright` (macOS) or
  `~/.cache/ms-playwright` (Linux).
- **Ticked:** Chromium present in at least one of the two. Say which.
- **Fix:** `npx playwright install --with-deps chromium` run inside
  `tests/acceptance` (guideline §3.7). Needs the Acceptance-test project row
  ticked (the `@playwright/test` version comes from there).
- **Blocks:** `sw-implement-feature` (e2e execution), `sw-verify-feature-ac-tests`.

## 7. ATS env

- **Check:** `tests/acceptance/.env` exists.
- **Ticked:** file exists and defines `APP_URL`, `SHOPWARE_ADMIN_USERNAME`,
  `SHOPWARE_ADMIN_PASSWORD` (the names guideline §3.7's `.env.example` block
  documents).
- **Fix:** copy `tests/acceptance/.env.example` to `tests/acceptance/.env` if
  the example is missing, write it from the guideline §3.7 template first —
  then ask the user for the real `APP_URL`/admin credentials (or
  `SHOPWARE_ACCESS_KEY_ID`/`SHOPWARE_SECRET_ACCESS_KEY` as the alternative the
  template lists) with a structured question tool if one is available, or
  directly otherwise; never invent values, never print them back once
  entered. Needs the Acceptance-test project row ticked.
- **Blocks:** `sw-implement-feature` (e2e execution), `sw-verify-feature-ac-tests`.

## 8. Plugin tests, per `custom/plugins/<Name>`

- **Enumerate:** `ls custom/plugins`; one row per directory found.
- **Check per plugin:**
  - PHP: `custom/plugins/<Name>/phpunit.xml.dist` and
    `custom/plugins/<Name>/tests/TestBootstrap.php` both exist.
  - Admin JS: only if `custom/plugins/<Name>/src/Resources/app/administration`
    exists — then also require `custom/plugins/<Name>/package.json` and
    `custom/plugins/<Name>/jest.admin.config.js` (or the project's equivalent
    name, e.g. `jest.administration.config.js`).
  - Storefront JS: only if
    `custom/plugins/<Name>/src/Resources/app/storefront` exists — then also
    require `package.json` and `jest.storefront.config.js`.
- **Ticked:** the PHP pair present, plus each applicable JS pair present.
- **Fix:** scaffold the missing files from the guideline templates —
  `phpunit.xml.dist` from §3.3, `tests/TestBootstrap.php` from §3.4 (fill
  `<Name>`/`<Vendor>` from `composer.json`), Jest config(s) from §3.5 (option
  (a), plugin-local preset), `package.json` scripts block from §3.5's closing
  JSON snippet. The `npm install` steps run inside the `web` container; if it
  is not running, stop and report that — sw-setup never starts the stack
  itself.
- **Blocks:** `sw-implement-feature` (PHPUnit/Jest execution for that
  plugin's ACs), `sw-verify-feature` (and its sub-skills, for that plugin).

## 9. Project wiki

- **Check:** `docs/project-wiki/` exists.
- **Ticked:** directory present.
- **Fix:** invoke skill `sw-document-feature --setup` (Skill tool) — it asks
  its own flavour questions and writes the scaffold; do not replicate that
  logic here.
- **Blocks:** `sw-document-feature`.

## 10. `.gitignore`

- **Check:** `.gitignore` contains all three lines:
  ```
  tests/acceptance/node_modules/
  tests/acceptance/.env
  tests/acceptance/test-results/
  ```
  (The harness tools' state, `var/.sw-agentic-harness/`, is not on this list:
  Shopware's `/var/*` rule ignores it, and the install's managed block covers a
  root without that rule. The installer's own record is not on this list
  either — it is the committed `.agents/sw-agentic-harness.lock`, never
  ignored.)
- **Ticked:** all three present (exact path forms, not just a substring match
  on directory name).
- **Fix:** append whichever of the three lines are missing, each under a short
  comment naming its owner (acceptance-test project). Idempotent — safe to
  re-run.
- **Blocks:** nothing directly; unticked means the next `git status` will
  show generated/secret files as untracked.

## 11. Package updates (optional)

This row covers **the harness package only**. The KB MCP is excluded — it is
pinned by the harness, so its version follows the harness and updating the
harness updates it (see row 4). The two visual editors ship inside the harness package, so
their version is the harness version. Never report an editor version here.

This row never blocks readiness. The update is its own choice in step 3, never
part of "Yes, run it".

- **Check:** one `npm view @shopware-ag/sw-agentic-harness
  version` call with a 10-second timeout. The installed version is
  `installed_version` in the `status --json` output step 1 already ran (it
  is the version in the committed lock; in plugin mode it is this skill's own pin). A failed or timed-out `npm view`
  reports "could not check" and nothing else — never an unticked row, never an
  error, never a blocked run. No network is a normal condition, not a fault.
- **Ticked:** the installed harness version equals npm's latest.
- **Unticked:** one line with both versions, `installed → available` — e.g.
  `harness 0.1.1 → 0.1.8`.
- **Fix:** only when the user selects the update in step 3; never otherwise. `<available>` is the version the row's `npm view` returned. The user's yes is the consent: this command is not pre-granted.
  - **Installer mode:**

    ```
    npx -y @shopware-ag/sw-agentic-harness@<available> install --json
    ```

    That command reuses the target agents in the lock and rewrites the installed
    `sw-setup` skill itself, so the newer skill takes effect on the next run: tell
    the user to run `sw-setup` again; do not re-run step 1 from the old skill
    text. The lock is committed, so the update is a change for the whole project.
  - **Plugin mode:** run no command. Tell the user to run
    `claude plugin update sw-ecosystem-agentic-harness@shopwareopenfoundations-sw-ecosystem`,
    restart Claude Code, then run `sw-setup` again; its Harness version row then
    offers the project step.
- **Blocks:** nothing. Out of date is not broken.
