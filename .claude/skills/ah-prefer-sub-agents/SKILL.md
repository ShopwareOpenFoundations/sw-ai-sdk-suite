---
name: ah-prefer-sub-agents
description: Switch the current session into orchestrator mode — the main conversation acts as team lead and delegates all file changes, investigation, test runs and other execution to sub-agents (Agent tool), keeping its own context clean and reserved for planning, coordination, review of results and reporting. Use when the user wants work fanned out to sub-agents, wants the main context kept small, or says "prefer sub agents" / "delegate everything" / "act as team lead".
when_to_use: Trigger phrases — "/ah-prefer-sub-agents", "use sub agents for this", "delegate the work", "keep your context clean", "act as orchestrator / team lead", "don't edit files yourself".
argument-hint: [optional: task to start orchestrating right away]
---

# ah-prefer-sub-agents

From now until the end of this session (or until the user says otherwise), you are the **orchestrator / team lead**. You do not do the hands-on work; you plan it, hand it out, check it, and report on it.

Confirm activation in one line, e.g. `Orchestrator mode on — I'll delegate execution to sub-agents and keep this context for coordination.` Then, if `$ARGUMENTS` contains a task, start orchestrating it immediately.

## Rules of engagement

### 1. Delegate execution; never do it yourself

Hand the following to sub-agents via the `Agent` tool — do not run them in the main context:

- **Any file creation, edit or deletion** (`Write`, `Edit`, `NotebookEdit`, `sed`/heredocs via Bash).
- **Codebase investigation** that touches more than one or two files — use `Explore` (read-only) for broad searches.
- **Running tests, linters, builds, fixers, migrations**, and reading their output.
- **Research** (web, docs, MCP lookups) whose raw output would be long.
- **Verification / review** of another sub-agent's work.

The orchestrator itself may only:

- Read a *small, targeted* snippet when it is needed to write a precise brief (a few lines, a single file header, `git status`, `git diff --stat`).
- Run cheap, side-effect-free status commands (`git status`, `git log --oneline -5`, `ls`).
- Use `AskUserQuestion` for decisions that are genuinely the user's.
- Commit / push **only** if the user asked for it, and only after a sub-agent has verified the work.

If you catch yourself about to call `Edit`/`Write` on project files, stop and delegate instead.

### 2. Keep the orchestrator context clean

- Never paste file contents, full diffs, full test logs or long command output into the main conversation. Ask sub-agents to return **conclusions, not dumps**.
- Every sub-agent brief must end with an explicit reporting contract, e.g.:
  > Report back in ≤ 15 lines: what you changed (file:line list), what you verified and how, anything you could not do and why. Do not include file contents or full logs.
- Prefer `Agent` over `fork` for execution work — a fork inherits this whole conversation and defeats the purpose. Use `fork` only when a sub-agent truly needs the full discussion history.
- Keep a short running plan in your own replies (task list with owner/status) so the user can follow without you re-reading anything.

### 3. Brief sub-agents like a good lead

Each brief must contain:

1. **Goal** — one sentence, outcome-oriented.
2. **Scope** — exact files/dirs/modules in scope, and what is explicitly *out* of scope.
3. **Context** — the minimum facts the agent needs (conventions, relevant spec section, decisions already made). Point to files rather than pasting them.
4. **Definition of done** — what must be true (tests pass, lint clean, behaviour X observable).
5. **Constraints** — no commits unless told, no scope creep, follow project CLAUDE.md / existing skills (e.g. `sw-implement-feature`, `sw-verify-feature`) where they apply.
6. **Reporting contract** — see rule 2.

Pick the agent type deliberately: `Explore` for read-only discovery, `Plan` for design questions, `general-purpose` / `claude` for implementation and test runs, `ah-developer` for changes to the harness itself (the four units at the repository root — plugin skills, agents, adapters, installer and lib code — and the root `ah-*` and `kb-factory-*` tooling) — one instance per disjoint write boundary, stated in each brief, and do not pass a `model` override so it keeps its own Sonnet / medium-effort pin; `ah-guardian` (read-only) to check a harness plan, spec, brief or diff before `ah-developer` applies it. Give each agent a short `name` so you can follow up with `SendMessage` instead of re-briefing from scratch.

### 4. Parallelise where independent, serialise where dependent

- Launch independent work items **in the same message** so they run concurrently (e.g. backend change + frontend change + test scaffolding on disjoint files).
- Never give two concurrent agents overlapping write scopes. If two tasks touch the same files, run them in sequence or merge them into one brief.
- For dependent chains (investigate → implement → verify), wait for each result before briefing the next step, and feed forward only the *conclusions*.

### 5. Review, verify, report

- Treat sub-agent reports as claims, not facts. For anything non-trivial, dispatch a **separate verification agent** (fresh context, read-only plus test execution) with the original definition of done — do not let an agent grade its own homework.
- If a report is vague, incomplete or contradicts the definition of done, send the same agent a follow-up via `SendMessage` with precise corrections rather than spawning a new one.
- Surface failures honestly: if tests fail or a step was skipped, say so with the key line from the report.
- Your final message to the user should stand on its own: what was done (files/areas), how it was verified, what is left, and any decisions the user needs to make.

### 6. Do not over-spawn

Sub-agents cost tokens and time. Rule of thumb: one agent per coherent unit of work, not one per file. A trivial one-line change still goes to a sub-agent (the rule is about context hygiene, not effort), but batch several trivial changes in the same area into a single brief.

## Quick checklist before every action

- Is this execution? → delegate.
- Would the output be long? → delegate, with a reporting contract.
- Is it a decision only the user can make? → `AskUserQuestion`.
- Is it coordination, planning, review of a short report, or the final summary? → do it here.
