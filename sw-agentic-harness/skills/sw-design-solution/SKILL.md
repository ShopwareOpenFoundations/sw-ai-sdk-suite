---
name: sw-design-solution
description: Turn a PRD (specs/<id>-slug.md) into a technical spec at specs/<id>-slug-spec.md. Applies TDD — every acceptance criterion gets an implementation plan and e2e coverage, with Shopware toolchain (shopware-cli/PHPStan/ESLint/Stylelint) conventions baked into decisions up front. Runs a clarification loop for the gaps that change the implementation plan, and on the user's say-so extracts project-wide architecture/stack decisions into ADR files (specs/<id>-slug-adr-<topic>.md) that gate readiness while proposed. Pre-checks vendor/ and the KB before it starts. Use when asked to write, draft, refine, or continue a tech spec / implementation plan. Never edits the source PRD or answers business/requirements questions — that's sw-design-requirements.
when_to_use: Trigger phrases — "write the tech spec for PRD 0007", "create an implementation plan for this PRD", "draft the spec", "continue spec 0007", "is this spec ready for implementation".
argument-hint: '[specs/<id>-slug.md | specs/<id>-slug-spec.md] [--editor]'
allowed-tools: Read Write Edit Glob Grep AskUserQuestion Agent Skill Bash(ls *) Bash(npx -y @shopware-ag/sw-agentic-harness@0.1.21 sw-specs-editor *) WebSearch WebFetch mcp__ShopwareDevKnowledgeBase__list_docs mcp__ShopwareDevKnowledgeBase__grep_docs mcp__ShopwareDevKnowledgeBase__read_doc mcp__ShopwareDevKnowledgeBase__kb_status
---

# sw-design-solution

> **Names.** Sub-agents and skills are named here without a prefix. When the host lists them with a plugin prefix (`<plugin>:<name>`), call the listed name. Name not found → retry once with the listed name that ends in `:<name>`.

Started in a folder without `.agents/sw-agentic-harness.lock`, stop with one message naming `sw-setup`.

Produce or advance one technical spec from one PRD. Technical decisions only.

## Hard boundary

Answers **how**, never **what**/**why**. Never re-litigate, question, or change any FR/AC's scope. The PRD is **read-only**; an unclear/inconsistent requirement is never edited or reinterpreted — flag it in **Open Questions**, or raise it in the clarification loop if it blocks a decision. A business/requirements question mid-run: one line that it belongs in the PRD, note if a real gap, return to technical work.

## Inputs

| Argument | Behaviour |
| --- | --- |
| `specs/<id>-slug-spec.md` | **Continue mode** — load, keep its ID, advance |
| `specs/<id>-slug.md` (a PRD) | **New spec** — PRD is the source of truth |
| Nothing | Ask for the PRD path — a tech spec is always written from one (§0.5) |
| `<path> --editor` | **Editor hand-off**, first reference file below. The path may be the PRD or the spec; it always resolves to `specs/<id>-slug-spec.md`, **drafted in the terminal first** when that file is missing or has no ACs yet, then opened automatically. The session edits the spec only — the PRD is reference only, with its own session |
| `<path> --editor-session <url> --batch <file>` | **Editor mode** — see `reference/editor-mode.md` |

## Procedure

**Before the first question or spawn, open and read every file in the table below, in order**, except `reference/editor-mode.md` (only for `--editor-session`) and `reference/adr-template.md` (only on Extract). Do not work from this page alone. `--editor` runs follow their own gate first.

| File | When | What it decides |
| --- | --- | --- |
| `reference/pre-check-and-target.md` | before touching the target file | editor flags, the two preconditions a run cannot work without, and how to establish the spec file |
| `reference/research-and-evidence.md` | after reading the PRD | version detection, KB lookups, the evidence rules, and the architecture guidelines pass |
| `reference/draft-and-spawn.md` | drafting the spec | architect/QA spawn briefs, merging their output, spot-checks, and cross-AC dependencies |
| `reference/toolchain-conformance.md` | while drafting, before finalizing | writing the spec so code conforms to Shopware's linters/static analysis on first write |
| `reference/clarification-loop.md` | when a gap changes architecture, data model, or test strategy | when and how to ask the user, and how answers are anchored |
| `reference/adr-flow.md` | before finalizing, when a decision affects the project as a whole | detecting, asking about, extracting, and gating on ADRs |
| `reference/readiness-and-report.md` | every run | the §7 confidence score, the loop that continues below 5/5, and the step 8 report |
| `reference/editor-mode.md` | invoked with `--editor-session` | how the procedure differs from the terminal flow |

## Reference files

Under `reference/` in this skill's directory:

- `tech-spec-template.md` — the section structure to fill; §3 is the per-AC contract `sw-implement-feature` and `sw-verify-feature` consume, §7 is the five-criteria readiness table that sets the confidence
- `adr-template.md` — the ADR file created on Extract
- KB via MCP — `read_doc { path: "guidelines/<version>/qa-guidelines.md" }` plus `be-qa-guidelines.md` / `fe-qa-guidelines.md` for test levels and directory layout the test tables must follow. AC marker convention: PHPUnit — method name contains `Ac<n>` plus `#[Group('<id>-ACn')]`; Jest — test title starts `AC-n:`; Playwright — `{ tag: ['@<id>', '@AC-n'] }`.
