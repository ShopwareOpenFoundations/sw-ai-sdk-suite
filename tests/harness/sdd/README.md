# SDD flow tests

Automated checks for the basic SDD flow of the Shopware Agentic Harness: the five skills
`sw-design-requirements` > `sw-design-solution` > `sw-implement-feature` > `sw-verify-feature` > `sw-document-feature`,
for Claude Code and Codex. Nothing grades with an LLM: every check is code over the run trace and the files on disk.

## Layers

| Layer | File | Cost | What it proves |
| --- | --- | --- | --- |
| 0. Install | `00-install.test.mjs` | free, 2 s | For each agent: the 5 skills are installed, their frontmatter is valid, every `reference/` file and every sub-agent or skill they name exists, files match the harness lock, the KB MCP is declared, hook scripts exist. The KB MCP is started over stdio and answers `kb_status` and `grep_docs` for `platform/` and `project/`. |
| 1. Stage | `01` to `05-*.test.mjs` | one skill run each | One skill on a frozen input (the output of a green chain run), so each stage is tested alone and always on the same input. |
| 2. Chain | `e2e.test.mjs` | the whole flow | All five skills in a row, each on the output of the previous one. Stops at the first failing stage. |

Every agentic run snapshots `specs/`, `docs/project-wiki/`, `custom/`, `tests/acceptance/` and `composer.*`,
then restores them and uninstalls any plugin it added (`KEEP=1` keeps everything for inspection).

## What each stage checks

| Stage | Flow | Artefact and behaviour | Contract |
| --- | --- | --- | --- |
| 1 requirements | skill loaded, KB used, `sw-product-manager` spawned | `specs/SDD-1-*.md` with ID, Status, Confidence, ACs, standard sections | writes only under `specs/` |
| 2 solution | skill loaded, KB used, `sw-shopware-architect` spawned | `-spec.md` with ID, Status, Source PRD, every PRD AC covered | PRD unchanged, writes only under `specs/` |
| 3 implementation | specialist sub-agent spawned, `sw-verify-feature` run at the end | one new plugin, installed and active, its PHPUnit suite green, a test naming every AC, verification report, the note visible on a real product page over HTTP | no wiki pages |
| 4 verification | the three verifier skills run in sub-agents | report with overall verdict and one row per AC | writes only its own report |
| 5 documentation | skill loaded | storefront feature page, `status` matching the verification (`built` only when fully verified, else `partially-built`), spec linked, relative links resolve, listed in the domain index | writes only under `docs/project-wiki/` |

The test feature is `fixtures/brief-free-shipping-note.md` (ticket `SDD-1`): a fixed storefront note, small enough to implement cheaply.

## Run

Like the other checks in `tests/harness/`, the suite runs by hand, never in CI: every agentic run costs money and needs a logged-in host.
It runs in place, on the repository's own `shopware-project/`, created once by `npm run setup`: `scripts/init-shopware-project.sh`,
then `lib/setup-project.mjs`, which adds what a project in use has and a fresh shop lacks: the project wiki (as
`sw-document-feature --setup` writes it), an accepted ADR on extension naming and the acceptance-test project (`fixtures/project/`).
PHP runs on the host and the database in Docker; start the shop before an agentic run.

```sh
cd tests/harness/sdd
npm run setup                                                 # once: shopware-project/ with the SDK installed
(cd ../../../shopware-project && symfony server:start -d --port=8000)
npm test                                                      # layer 0, both agents, free
AGENT=claude npm run test:stages                              # the five stages on the committed frozen inputs
AGENT=codex npm run test:stage 03-implement.test.mjs          # one stage
FREEZE=1 npm run e2e                                          # the whole chain; a green run refreshes fixtures/SDD-1/
```

| Variable | Effect |
| --- | --- |
| `AGENT` | `claude` (default) or `codex` |
| `MODEL` | model override passed to the agent (`--model` / `-m`) |
| `BUDGET_USD` | per-run budget cap for Claude (default per stage in `lib/stages.mjs`) |
| `KEEP=1` | do not restore the project after a run |
| `FREEZE=1` | store each green stage's output as the next stage's fixture |
| `REPORT=0` | write no report |

Preconditions are checked first and fail with the fix to run: SDK installed for the agent, `vendor/`, the project wiki, the
database container and the storefront up. Codex trusts the project for each run only (`-c projects."<dir>".trust_level`),
nothing is written to `~/.codex/config.toml`. A project with a Docker `web` service runs PHP there instead.

## Reports and logs

Each finished stage or chain run writes `tests/harness/reports/<date>-sdd-<agent>-<stage|chain>.md`: result per stage, the open
question rounds, cost (Claude: `total_cost_usd`, the API list-price equivalent, not what a subscription login pays) or tokens
(Codex), duration. Reports hold no session ids, absolute paths or raw streams; the raw streams stay in `.runs/<timestamp>/`,
which is not committed. The frozen inputs in `fixtures/SDD-1/after-0N/` are committed.

## Known limits

- A model is not deterministic: a stage that passes once can fail on the next run. Run a stage several times before calling it broken or fixed.
- Runs are unattended, so clarification questions are not exercised: gaps go to Open Questions, answered with the recommended option. A question with no options (Codex writes `**Q-n · Title.**` verification gaps) gets a fixed "decide from the installed code and the docs" answer. A question that needs a fact (a name, a URL) cannot be closed that way: such facts belong in the brief or in `fixtures/project/`.
- Claude Code runs with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`: a headless run ends with the main turn, and a background sub-agent would be cut off.
- Runs read the user's own `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`, as any session does: personal rules can change the artifacts.
- Host PHP: the suite runs `bin/console` and PHPUnit with `-d memory_limit=2G`; with the stock 128M a failed `cache:clear` leaves a container that points at a removed plugin and the shop answers 500.
- `fixtures/SDD-1/after-02` is not a raw skill output: its snippet file names were corrected by hand (6.7 `translation:lint-filenames` rejects region-only files) and AC-6 was redesigned by `sw-design-solution` after `sw-implement-feature` showed that clearing a snippet in the Administration deletes the row. One defect is left in on purpose: AC-5 asks for escaped Twig output, but Shopware stores snippet values already HTML-escaped, so a value with `&` shows as `&amp;amp;`. A stage 3 run whose test uses such a character fails there and reports the feature not complete; a run whose test does not, passes.
- Codex JSONL names no sub-agent role: the parser reads it from the sub-agent's session rollout under `~/.codex/sessions/`.
