---
name: ah-pr-review
description: Review a PR strictly for agentic-harness quality — .claude/** (skills, agents, agent-memory, guidelines, settings), .mcp.json, CLAUDE.md/AGENTS.md, and the instruction files of the four units at the repository root (plugin skills, agents, adapters, MCP and plugin manifests; lib skills; KB tooling in .claude/) — against 10 fixed checks (scope, portability, leanness, cross-harness compatibility, structural integrity, frontmatter conformance, duplication, secrets, actionability). Any functional/business-code change in the PR is flagged as an issue by itself, never reviewed for correctness — that's /code-review's job. Outputs one markdown table. Default run is table-only with zero GitHub calls; --comment (explicit opt-in only) additionally posts the table as a PR review.
when_to_use: Trigger phrases — "review this PR for harness changes", "ah-pr-review PR 19", "audit the agentic harness diff", "review AH changes in this PR".
argument-hint: [PR number | PR URL] [--comment]
allowed-tools: Read Glob Grep Bash mcp__github__pull_request_read mcp__github__pull_request_review_write mcp__github__add_comment_to_pending_review
---

# ah-pr-review

Review one PR's diff for agentic-harness quality only. Never evaluate functional/business code — flag that it exists and stop there.

## Scope

**In scope:** `.claude/**` (skills, agents, agent-memory, guidelines, settings.json/settings.local.json, commands), `.mcp.json`, `.claude-plugin/marketplace.json`, any `CLAUDE.md` or `AGENTS.md`, and in the units: `sw-ecosystem-agentic-harness/{skills,agents,adapters,project}/**`, `sw-ecosystem-agentic-harness/{.mcp.json,mcp.json,plugin.json,.claude-plugin}`, `sw-specs-editor/skills/**`, `sw-tender-discovery-tool/skills/**`. Generated files (`adapters/**`, `project/hooks/sw-knowledge-routing.mjs`, `project/entry/cursor/*.mdc`) are checked for drift against their sources (`npm run gen:check`), not reviewed line by line.
**Out of scope:** everything else — app code, the units' `bin/`, `lib/`, `src/`, `scripts/`, `test/`, migrations, `specs/` decision log, `fixtures/`, `tests/`, docs outside `.claude/`; `shopware-project/` is installed output and is never in a PR.

## Inputs

| Argument | Behaviour |
| --- | --- |
| PR number or URL | Review this PR |
| `--comment` | Also post the table as a PR review comment. Off by default — no GitHub write, no MCP/`gh` call for posting unless this is explicitly passed. |
| Nothing | Ask the user for the PR number/URL |

## Procedure

1. **Get the diff.** Try `gh pr diff <n>` and `gh pr view <n> --json files,headRefOid` via Bash first. Only if `gh` isn't installed/authed, fall back to `mcp__github__pull_request_read` (`get_files`, `get`). If neither works, stop and tell the user — never guess at the diff.
2. **Split changed files** into in-scope (harness, per *Scope* above) and out-of-scope.
3. **Every out-of-scope file is one table row** (Check 1) — do not open or evaluate its content, only note it's there.
4. **Run Checks 2–10 against in-scope files only.**
5. **Output the table.** Nothing else — no prose summary, no restating the diff.
6. **If `--comment`:** confirm the target repo/PR if ambiguous, then post the table as one PR review via `mcp__github__pull_request_review_write` (`method: create`, `event: COMMENT`, table as `body`) or `gh pr comment` if MCP isn't available.

## The 10 checks

1. **Out-of-harness scope** — any changed file outside the *In scope* list above. Impact scales with how much of the PR it is: critical if it's the majority (a harness PR masking functional work), major if mixed with real harness changes, minor if trivial. Content is never reviewed, only its presence.
2. **Portability** — a skill/agent/guideline hardcodes project-specific state: absolute paths, docker image names/tags, DB/table names, spec or plugin numbers, tokens. A distributable-plugin harness must work unmodified in a fresh project.
3. **Agent-memory hygiene** — new `agent-memory/**` files: genuinely learned per-installation facts, or seeded/example content shipped with the package? Do they reference a spec, plugin, or file that doesn't actually exist in the repo? Stale or fabricated memory is worse than none. We should focus on general knowledge applicable to any Shopware project, not just a specific feature.
4. **Lean & direct** — hedging, repetition, restating-the-obvious, or essay-style prose in instructions. A skill/agent instruction is a directive an agent executes, not an explainer.
5. **Cross-harness compatibility** — anything that only works in Claude Code specifically (a Claude-only tool name with no fallback, Claude-Code-only slash-command syntax, an assumption about subagent orchestration Codex doesn't have) without being marked optional or phrased generically enough for another agentic CLI to follow.
6. **Structural integrity** — every reference to another skill/agent/template section (`sw-qa-engineer`, `§3`, a file path) must resolve to something real, in this diff or the existing repo. No phantom references.
7. **Frontmatter conformance** — `name`/`description`/`when_to_use`/`argument-hint` present on every new/changed `SKILL.md`; `allowed-tools` scoped to least privilege (a read-only reviewer doesn't get `Write`/`Edit`); `description` is dense, not marketing copy.
8. **Duplication/conflict** — a new instruction restates or contradicts an existing rule elsewhere in `.claude/` (another skill, an agent, a guideline). One source of truth per rule.
9. **Secrets/credentials** — any token, PAT, API key, connection string, or credential-shaped string committed in any harness file. Always critical.
10. **Actionability** — every new instruction is a concrete, checkable step (a command, a file/pattern to grep for, a yes/no condition), not vague guidance ("try to be careful", "consider doing X") an agent can't execute deterministically.

## Output format

One table, most severe first:

| Issue | What | Description | Impact | Fix recommendation |
| --- | --- | --- | --- | --- |
| 1 | `<file>:<line>` or `<file> (whole file)` | 1–2 sentence description tied to the check | critical / major / minor | concrete fix |

Omit checks with nothing to report — don't pad the table with passing rows. End with one line: `N issues (X critical, Y major, Z minor)` or `No harness issues found.`

## Boundaries

- Report-only, same contract as `sw-verify-feature`: never edit, never fix, never touch git.
- Never evaluates functional/business logic correctness, even for out-of-scope files it's easy to comment on — that belongs to `/code-review`, not here.
- `--comment` is the only path that touches GitHub; the default run makes zero network/MCP calls beyond fetching the diff.
