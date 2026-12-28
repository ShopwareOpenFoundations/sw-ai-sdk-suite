# Harness tests

Tests of the harness as a whole: each check starts headless agent sessions inside a Shopware project and judges what the agents did from the session transcript. They run by hand, never in CI: every session costs money (about 1 USD per Claude Code run) and needs a logged-in host. Tests of one unit live in that unit's folder.

The SDD flow suite (the five `sw-*` skills as a chain, evidence collection and analysis) is in `sdd/`, with its own `sdd/README.md`. The rest of this file is about the other checks.

## Start a check

1. `scripts/init-shopware-project.sh` creates `shopware-project/` (own git repository, SDK installed by `ah-rewire`).
2. Start from inside the project: `cd shopware-project && ../tests/harness/kb-adoption/check-kb-adoption-plan.sh`. `--project <dir>` points a run at another project, including a private one wired by `ah-rewire --target`.
3. The repository root is refused as a project.

Every check first asserts that the project session loaded nothing from the SDK root: no `ah-*` or `kb-factory-*` skill or agent in the session listing. A run that fails this is void (exit 2, no report).

Exit codes: 0 every run used the KB, 1 at least one did not, 2 setup error or void run.

## Checks

| Script | Host | Measures |
| --- | --- | --- |
| `kb-adoption/check-kb-adoption-plan.sh` | Claude Code | Main session, three planning prompts that never mention the knowledge base: does it call the `ShopwareDevKnowledgeBase` tools on its own? KB calls counted from the session transcript, main session and sub-agents |
| `kb-adoption/check-kb-adoption-explore.sh` | Claude Code | The built-in Explore sub-agent, asked three "where/how does X work" questions: does Explore itself call the KB? Only calls inside Explore's own transcript count |
| `kb-adoption/check-kb-adoption-plan-codex.sh` | Codex | Same planning prompts through `codex exec --json`. KB calls counted from the `mcp_tool_call` events, cross-checked against the session file under `~/.codex/sessions/` |

Options common to all three: `--runs N` (default 3 per prompt), `--jobs N` (parallel sessions), `--model`, `--prompt` (repeatable), `--out` (raw streams, default under `$TMPDIR`). Claude Code: `--mode plan|default`. Codex: `--sandbox read-only|workspace-write`.

Codex notes: the project is trusted for the invocation only (`-c projects."<dir>".trust_level`), nothing is written to `~/.codex/config.toml`. The session-file event shape (`mcp_tool_call_end`) is not yet proven against a real run; a `kb-unused` result with no stderr cannot tell "not called" from "not started", so check `codex mcp list` in the project when a run shows zero calls.

## Reports

Each finished run writes `reports/<date>-<check>.md`: result per prompt, KB calls, tokens or cost, duration. They are committed. They hold no session ids, absolute paths or raw streams; those stay in `--out`.
