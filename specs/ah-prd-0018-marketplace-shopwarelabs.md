# ah-prd-0018: Marketplace move to shopwareLabs/ai-coding-tools

Status: draft (2026-12-16). Decisions D1 to D4 taken by the maintainer on 2026-12-16; the upstream change is prepared, not yet opened.

## Scope

- In: list the plugin `sw` in the marketplace `shopware-ai-coding-tools` (repository `shopwareLabs/ai-coding-tools`); retire the marketplace `shopwareopenfoundations-sw-ecosystem`; move the plugin id everywhere this repository names it.
- Out: where the plugin code lives (stays `sw-agentic-harness/`); the npm installer channel; Codex (their `.agents/plugins/marketplace.json` is untouched); the Anthropic directory listing (see Open).

## Decisions

- D1 The code stays here. Their entry is a `git-subdir` source on `sw-agentic-harness`, with no `ref`: it tracks the default branch. The default-branch rule of PRD 0016 still applies.
- D2 The plugin name stays `sw`. New id: `sw@shopware-ai-coding-tools`. Skills stay `/sw:sw-<skill>`.
- D3 Our marketplace is retired: `.claude-plugin/marketplace.json` stays as a file with `plugins: []` and `renames: {"sw": null}`.
- D4 The maintainer pushes the upstream branch. Order: the upstream PR merges first; this repository's change merges and releases after it.

## Verified facts

| Topic | Fact |
| --- | --- |
| `git-subdir` source | Fields `url`, `path`, `ref`, `sha`; one subdirectory fetched with a sparse checkout; no `ref` means the default branch. |
| Display before install | For a non-relative source, users see only the entry's own fields until they install; so the entry carries `description` and `homepage`. |
| Updates | A user gets a new copy only when the computed version changes; `version` comes from `plugin.json` first. `ah-release` already bumps it. |
| `renames` | Works inside one marketplace only; `null` drops the old key from the user's scopes with "Removed from the … marketplace". No cross-marketplace migration exists. |
| Auto-update | Off for a marketplace by default; a user or an admin turns it on. So an existing `sw@shopwareopenfoundations-sw-ecosystem` install stays enabled until its owner updates or removes the marketplace. |
| Upstream CI | `validate-versions.sh` resolves every `source` as a `./` path; a `git-subdir` object fails it. The issue-template check requires every marketplace name in the plugin dropdown. |
| Runtime check (2026-12-16, CLI 2.1.349, throwaway config folder) | From the prepared upstream clone: `claude plugin marketplace add`, then `claude plugin install sw@shopware-ai-coding-tools` installed 0.1.21 from `master`: 13 skills, 8 agents, `hooks/hooks.json`. |

## Changes upstream (prepared in `external/ai-coding-tools`, uncommitted)

1. `.claude-plugin/marketplace.json`: the `sw` entry (`git-subdir`, `description`, `homepage`).
2. `.github/scripts/lib/version-operations.sh`: `list_local_plugins` lists entries whose `source` is a string. `validate-versions.sh` and `update-versions.sh` use it; `update-versions.sh --plugin sw` stops with "versioned in its own repository".
3. `.github/ISSUE_TEMPLATE/plugin_component_other.yml`: `sw` in the plugin dropdown (written by their `update-issue-templates.sh`).
4. `README.md`: table row and a `### sw` section (install, project step, example prompts, issues go to this repository).
5. `AGENTS.md`, `docs/marketplace-schema.json`: `source` may be a `git-subdir` object.

## Changes in this repository

1. `.claude-plugin/marketplace.json`: `plugins: []`, `renames: {"sw": null}`; the description says where `sw` moved; `metadata.version` leaves.
2. Plugin id `sw@shopware-ai-coding-tools` in `sw-agentic-harness/lib/commands.mjs` (`PLUGIN_INSTALL`) and `sw-setup/reference/rows.md` (update command).
3. `project/config/claude-settings.json` `pluginSwitch`: the new id only, `false`. Why:
   - `apply` never retires a stale `json-merge` pointer (`lib/entry-files.mjs` `staleEntries` covers router fences and the Cursor rule only). Existing installer projects keep their lock-owned old `false` key, so the double load stays blocked there.
   - `switchToPlugin` reverts only the pointers in the current config (`lib/mode.mjs`). The old key stays in plugin mode, harmlessly; `uninstall` removes it.
   - `uninstall` reverts every lock entry. A key Claude Code already deleted reports `missing` (`lib/actions.mjs`) and nothing fails.
   - Keeping both ids would churn: a missing key previews as `create`, so every `apply` rewrites the committed file after Claude Code drops the old key under `renames: null`.
   - Remaining gap: a new installer project whose developer still has the old id enabled at user scope and never refreshed the old marketplace. The migration block in the docs covers it.
4. Tests: `content.test.mjs` (no marketplace version or entry checks; the switch names `sw@shopware-ai-coding-tools`; the retired file holds `plugins: []` and `renames.sw === null`), `mode.test.mjs` (`SWITCH`), `latest-pin.test.mjs` (update command). One upgrade test: in a project whose lock and settings hold the old `false` key, `apply` writes the new key without a conflict and leaves the old one; once the old key is deleted, `apply` does not recreate it; `uninstall` exits 0, removes the new key and reports the old one as missing.
5. `ah-release/reference/units.md`: `../.claude-plugin/marketplace.json` leaves the version files and the version check.
6. Docs: `README.md`, `docs/setup/installation.md` (incl. the user-scope line), `docs/setup/update.md`, `docs/get-started/quick-start.md`, `docs/components/agentic-harness.md` (id line and plugin paragraph), `sw-agentic-harness/README.md` (install block; the claim that CI keeps the root marketplace version equal to `package.json` goes): install from `shopwareLabs/ai-coding-tools`. `docs/setup/uninstallation.md`: the existing uninstall commands use the new id, plus a "Moving from the old marketplace" block — uninstall the old id at its scope, remove the old marketplace, add the new one, install `sw@shopware-ai-coding-tools` at the same scope; a project-scope install changes the committed `.claude/settings.json`.
7. `sw-agentic-harness/CHANGELOG.md`: the new id and the migration steps.
8. The retired file is validated without `--strict`: `--strict` fails it on the warning `plugins: Marketplace has no plugins defined` (CLI 2.1.349, temp copy); a plain run still fails on errors such as a broken `renames` chain. Four places: `.github/workflows/ci.yml` (step renamed to the retired marketplace), `.claude/agents/ah-developer.md`, `sw-agentic-harness/README.md`, `sw-agentic-harness/CONTRIBUTING.md`. `ah-pr-review` keeps the file in scope.
9. `.gitignore`: `/external/` for clones of repositories we contribute to.

Gates: harness `npm test`, `npm run gen:check`, `node scripts/check-pack.mjs`; `claude plugin validate --strict` on `.claude-plugin/plugin.json`, `skills`, `agents`; `claude plugin validate` on the retired marketplace.

## Open

- Anthropic directory listing (PRD 0016): whether the submission names our marketplace or only the repository path. Unverified.
- The upstream entry's `description` is hand-synced with `plugin.json`; no test guards it once the marketplace checks leave `content.test.mjs`.
- Unverified: whether Claude Code drops a `false`-valued old key from project scope under `renames: null` (the docs describe an enabled key); item 3 holds either way. The `--strict` result on the CI pin 2.1.347 (run on 2.1.349 only).
- `forceRemoveDeletedPlugins` is not set: `renames: null` already turns the old id off for users who update the marketplace.

## Sources

- https://code.claude.com/docs/en/plugin-marketplaces.md
- https://code.claude.com/docs/en/plugins/marketplace-reference.md (Plugin sources, git-subdir, renames)
- https://code.claude.com/docs/en/plugins/host-marketplace.md (Release a new version, Migrate users with a renames map)
- `shopwareLabs/ai-coding-tools` @ `a276558`: `.claude-plugin/marketplace.json`, `AGENTS.md`, `README.md`, `.github/workflows/validate.yml`, `.github/scripts/{validate-versions,update-versions,validate-issue-templates,discover-components}.sh`, `.github/scripts/lib/version-operations.sh`, `docs/marketplace-schema.json`
- Repo: `.claude-plugin/marketplace.json`, `sw-agentic-harness/.claude-plugin/plugin.json`, `sw-agentic-harness/lib/commands.mjs`, `sw-agentic-harness/lib/mode.mjs`, `sw-agentic-harness/lib/hosts.mjs`, `sw-agentic-harness/project/config/claude-settings.json`, `sw-agentic-harness/test/{content,mode,latest-pin}.test.mjs`, `sw-agentic-harness/skills/sw-setup/reference/rows.md`, `.claude/skills/ah-release/reference/units.md`, `.github/workflows/ci.yml`, `specs/ah-prd-0016-plugin-publishing.md`
