# SDD flow tests

Does the basic SDD flow of the Shopware Agentic Harness work as it is installed in the Shopware project: the five skills
`sw-design-requirements` > `sw-design-solution` > `sw-implement-feature` > `sw-verify-feature` > `sw-document-feature`,
and the Specs Editor, for Claude Code and Codex.

The suite tests the project folder as is. It installs no plugin and no package, runs no `ah-rewire` and creates no project:
that is the operator's job. It works in two separate steps.

1. **Collect** (`collect.mjs`): runs the skills headless and saves what happened into `.runs/<timestamp>/`. It judges nothing.
2. **Analyze** (`analyze.mjs`): reads only that folder and applies fixed rules. No LLM grades anything. An agent may comment
   on a result; it never sets or changes one.

## Before a run

1. A Shopware project with the harness installed, by default `shopware-project/` (`scripts/init-shopware-project.sh` creates
   one, with the installer copy of this tree wired in).
2. `npm run setup` once: test data only (the project wiki, an accepted ADR on extension naming, the acceptance-test project
   from `fixtures/project/`). It stops and names what is missing. See *Another project* for a project elsewhere.
3. A running shop (`docker compose up -d`, `symfony server:start -d --port=8000` in the project) and a logged-in `claude` or `codex`.
4. No `specs/SDD-1-*` file in the project.
5. For the Specs Editor: the package the installed `sw-specs-editor` skill names has to be available without a download.
   With an `npx` command, run its `guide` once beforehand, or the editor is reported as unknown.

```sh
cd tests/harness/sdd
npm test                                   # unit tests of the analyzer: no shop, no login, no money
npm run test:install                       # layer 0: is the flow wired in the project; free, needs the project
npm run collect                            # the whole chain, Claude Code
npm run collect -- --agent codex           # the whole chain, Codex
npm run collect -- --stage 3               # one stage on its frozen input from fixtures/SDD-1/
npm run analyze -- .runs/<timestamp>       # result and report
```

`collect` options: `--agent claude|codex`, `--stage <1-5 or key>`, `--model`, `--budget-usd` (Claude, per run; defaults in
`lib/stages.mjs`), `--keep` (leave the project as the run left it), `--project <dir>`.

### Another project

```sh
npm run setup -- --project /path/to/shop
SDD_PROJECT=/path/to/shop npm run test:install
npm run collect -- --project /path/to/shop
```

The default is `shopware-project/`. A relative path is resolved from `tests/harness/sdd`.

## Testing the plugin installation

The question "do the skills work as a plugin" is answered only by a full chain run against a plugin installation (Claude Code;
Codex has the installer mode only). The operator switches the project, in `shopware-project/`:

```sh
claude plugin marketplace add "$(cd .. && pwd)"                 # this checkout; or ShopwareOpenFoundations/sw-ai-sdk-suite
claude plugin marketplace list                                  # the marketplace name
claude plugin install sw@<marketplace name> --scope project
node ../sw-agentic-harness/lib/cli.mjs apply --yes --config-only --switch --agent claude-code
claude plugin enable sw@<marketplace name> --scope project     # turns the plugin back on
claude plugin list
```

The switch can remove the `enabledPlugins` entry and leave the plugin disabled, so the list must show `sw` as enabled.

The switch keeps installed files that were edited after the install, and `ah-rewire` edits them. Delete the `sw-*` entries it
reports as kept under `.claude/skills/` and `.claude/agents/`, or the session holds both copies: the report then says so and
does not count the run as a plugin run. Plugin skills run the published npm package for the editor.

The KB is not part of the plugin: it is the one `.mcp.json` names. After `ah-rewire` that is still the unit folder, because the
switch leaves the edited entry in place. To test the published KB, delete the `ShopwareDevKnowledgeBase` entry from
`.mcp.json` and run the installer step again; it writes the published package:

```sh
node ../sw-agentic-harness/lib/cli.mjs apply --yes --config-only --agent claude-code
```

Then `npm run collect` and `npm run analyze`.

The install mode is read from the lock, `enabledPlugins`, `claude plugin list --json`, the installer copies and, strongest,
the init event of the run, which shows what the session loaded. Sources that disagree are all listed in the report.
The plugin is matched by its name `sw`, under any marketplace.

## Evidence

One folder per run, not committed (it holds session transcripts):

| Path | Content |
| --- | --- |
| `manifest.json` | format and suite version, agent, CLI, model, Shopware, harness, commit, install mode and its facts, stages, inputs, rounds with answers, times, exit codes, every evidence file, collection errors |
| `stage-N-<key>/round-M/` | `stream.jsonl`, `stderr.txt`, `sessions/` (Claude transcripts, Codex rollouts of the main thread and every sub-agent, under neutral names; the manifest maps them), `document.md` after a resume round |
| `stage-N-<key>/` | `changes.json`, `after/` (written files, feature documents, wiki indexes), `before/` (originals), `links.json`, PHPUnit output, product page |
| `editor/` | CLI output, HTTP answers, page |

A collection step that fails is recorded and the others still run. After the run the project is restored: `specs/`,
`docs/project-wiki/`, `custom/`, `tests/acceptance/`, `composer.*`, and plugins the run added are uninstalled.

**Do not work in the project while a run is going.** Every file added or edited under those paths during a run, yours too, is
removed or reverted. A folder under `custom/plugins` or `custom/static-plugins` that existed at the start is never removed as
a whole; a folder created during the run is. A restore step that fails is listed in the collection errors.
A symbolic link created during the run is removed itself and never followed; a link that existed at the start is put back.
A file that cannot be read at the start stops the collection before the run.

Ctrl-C or SIGTERM stops the agent with its children, restores the project once (not with `--keep`), records the interruption and
exits non-zero; the analyzer never rates such a run as passed. A hard kill (SIGKILL, power loss) still skips the restore.

A document that is not Ready after a design stage is resumed as a user would do it, at most 3 rounds: every open question gets
the recommended option, else the first; a question without options gets "decide from the installed code and the docs".
This is run control, not judgement. A chain stops only when the next stage's input does not exist, and records that.

## Results

`analyze.mjs` writes `<date>-sdd-<agent>-<chain|stage-key>-<time>.md` and `.json` into `tests/harness/reports/` (`--out` for another
folder). Every check has an id, a kind, a status (`pass`, `fail`, `unknown`), a reason and a pointer into the evidence.
Missing evidence is `unknown`, never `pass`. The same folder gives the same result.

Exit code: `0` every flow check passes, `1` a flow check fails, `2` none fails but one is unknown (or the folder cannot be read).

**Flow checks** decide the result:

| Check | Passes when |
| --- | --- |
| `input` | the previous stage's output is there |
| `run` | each round ended with a result, exit 0. Stopped by the time or cost limit, an API outage or usage limit, or without an end result: `unknown` |
| `discovered` | Claude: the skill is in the session's skill list (`sw:` prefix in plugin mode) |
| `skill`, `skill.<name>` | the saved session shows the skill's instructions loaded, or its Skill call succeeded. A mentioned path or a failed read does not count |
| `kb-status` | Claude, every round: the session started with the KB connected. Missing, disabled, failed or waiting for login fails; still connecting is `unknown` unless a KB call succeeded |
| `kb` | at least one KB search or read (`grep_docs`, `read_doc`) succeeded (stages 1 and 2 need one; others when they search or read) |
| `agent.<name>` | the needed sub-agent calls returned a successful result |
| `agent-names` | listed only when it fails: the host rejected a sub-agent name, also when a later attempt worked |
| `output` | the stage wrote its document, plugin, report or wiki page |
| `editor` | the editor started as the installed skill starts it, and the page and the session answered |

A call counts only when its own result shows it worked: Claude `tool_result` without `is_error` (for a background sub-agent
its task notification), Codex item status, `exit_code`, `error` and the sub-agent rollout.

A run stopped from outside the harness makes what it did not reach `unknown`, also the missing input of the next stage. What went
wrong before the stop still fails. Every failed call is listed in the report under *Failed calls*.

**Quality notes** never change the result: confidence and Ready state, AC coverage, document sections, write
contracts, plugin active, PHPUnit, tests naming every AC, the note on a product page, verification verdict, wiki front matter
and links. Findings about artefact quality are written down in the report and not fixed here.

**Skill rating**, first match wins:

| Rating | Rule |
| --- | --- |
| unknown | the stage did not run |
| broken | the skill does not load, or its output is missing |
| partly broken | another flow check of the stage fails |
| unknown | a flow check is unknown, none fails |
| alive | every flow check passes |

**Specs editor**: `works`, `does not work` or `unknown` (not collected).

## Fixtures

`fixtures/brief-free-shipping-note.md` is the test feature (ticket `SDD-1`): a fixed storefront note. The inputs of single
stages in `fixtures/SDD-1/after-0N/` are frozen. `after-02` is not a raw skill output: its snippet file names were corrected
by hand and AC-6 was redesigned. One defect is left in on purpose: AC-5 asks for escaped Twig output, but Shopware stores
snippet values already HTML-escaped, so a value with `&` is shown double-escaped.

## Known limits

- A model is not deterministic: run a stage several times before calling it broken or fixed.
- Runs are unattended, so clarification questions are not exercised.
- Claude Code runs with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`: a headless run ends with the main turn.
- Runs read the user's own `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`, as any session does.
- Claude Code loads the project's `.mcp.json` itself, so MCP servers from the user's own configuration load too. claude.ai
  connectors are switched off, and the suite allows only the KB tools; the user's own permission settings still apply.
- Host PHP: `bin/console` and PHPUnit run with `-d memory_limit=2G`.
- Codex trusts the project for each run only; nothing is written to `~/.codex/config.toml`.
