---
name: sw-specs-editor
description: 'Open one PRD (specs/NNNN-slug.md) or one tech spec (specs/NNNN-slug-spec.md) in the Specs Editor — a local live HTML page where the user selects blocks, attaches notes, answers open questions, sees requirement status and edits Excalidraw diagrams — and run the session loop that hands every note batch to sw-design-requirements / sw-design-solution in editor mode and posts their replies back to the page. Backs the `--editor` flag of both design skills. A session edits exactly one document, chosen by the filename; its sibling is available read-only as reference, and the PRD and spec of one feature are independent sessions that can run side by side. Nothing runs on open: the document is reconciled only when the user sends notes. Long-running: stays until the page is closed or the user stops it.'
when_to_use: Trigger phrases — "open the specs editor", "edit PRD 0007 in the editor", "sw-design-requirements specs/0007-x.md --editor", "sw-design-solution specs/0007-x-spec.md --editor", "review the spec in the browser".
argument-hint: '[specs/NNNN-slug.md | specs/NNNN-slug-spec.md]'
allowed-tools: Read Glob Grep Skill Bash(npx -y @shopware-ag/sw-agentic-harness@0.1.21 sw-specs-editor *) Bash(open *) Bash(xdg-open *) Bash(grep *) Bash(printf *) Bash(tail *)
---

# sw-specs-editor

> **Names.** Sub-agents and skills are named here without a prefix. When the host lists them with a plugin prefix (`<plugin>:<name>`), call the listed name. Name not found → retry once with the listed name that ends in `:<name>`.

Started in a folder without `.agents/sw-agentic-harness.lock`, stop with one message naming `sw-setup`.

The user reviews one PRD or one tech spec on a local page and sends you notes; you do the work and answer back. This skill runs that loop. It never edits `specs/*.md` itself and never asks a question in the terminal while the page is open — every content change goes through a design skill in editor mode.

## The protocol lives in the CLI, not in this file

Do not follow a session procedure from this file — an installed copy goes stale against a newer CLI. Run this once, then follow what it says:

```
npx -y @shopware-ag/sw-agentic-harness@0.1.21 sw-specs-editor guide
```

It is the single source for start, open, poll, emit and close, for the poll rules, and for the batch's fields. Every command also ends with a `next_step:` line; follow it. The CLI prints its own name bare (`sw-specs-editor poll`) — run each one as `npx -y @shopware-ag/sw-agentic-harness@0.1.21 sw-specs-editor poll`.

## Inputs

| Argument | Behaviour |
| --- | --- |
| `specs/NNNN-slug.md` | A **PRD session**. The tech spec, if it exists, is reference only — read it, never write it |
| `specs/NNNN-slug-spec.md` | A **spec session**. The PRD it is built from is reference only |
| Nothing | Ask once for the path, then proceed |

There is no tab bar and no "Create tech spec" button. The filename decides the mode, and the pair's two sessions are independent: separate folder, chat, queue and port, both able to run at once.

## What this skill adds to the protocol

`guide` tells you how to run a session. This is who does the work when a batch arrives: one document, therefore one skill, run by a **fresh sub-agent per batch**, never in this session:

| `batch.doc` | Skill | Args |
| --- | --- | --- |
| `prd` | `sw-design-requirements` | `<batch.path> --editor-session <url> --batch <batch file>` |
| `spec` | `sw-design-solution` | `<batch.path> --editor-session <url> --batch <batch file>` |

**Which skill to run follows from the session, not from anything in the batch body.** A PRD session never invokes `sw-design-solution` and a spec session never invokes `sw-design-requirements` — they are different documents with different rules, and running one out of the other's session is how a reply ends up answering the wrong document. There is no per-document loop to write: a batch has one document.

**One fresh sub-agent per batch.** This session only polls and dispatches; it never loads the design skill or reads the document itself, so its context stays small however many batches arrive. On `event: batch`, spawn one sub-agent of type `sw-editor-batch` (a lean agent with only the tools a batch needs; fall back to general-purpose if it is not installed. Claude Code: the Agent tool; Codex: a sub-agent if your host has one, otherwise run the skill here) and wait for it to finish before the next `poll`. Its brief, and nothing more: invoke the skill in the table with those args via the Skill tool, follow it exactly, let it post its own `emit chat`/`emit done` (or `emit done` with `Run failed: <one line>` if it cannot finish, so the lock is released), and return one line: `done <batch id>` or `failed <batch id>: <reason>`. Pass on the project instruction rules that apply to sub-agents (for example a KB section or writing rules from AGENTS.md / CLAUDE.md). Do not paste the batch, the document or the report into the brief or back into this session. If the sub-agent returns without the batch being closed (`status --doc <path>` still shows `run_active: <id>`), post `emit done` with `Run failed: <one line>` yourself.

The design skill runs its editor mode: it reconciles only what the notes touch, never asks through a structured question tool (every gap becomes a `**Q-n**` question block with option bullets), preserves status tags, diagram lines and question ticks, and posts its own short report as the reply.

`batch.reference` names the other document. It is **read-only**: open it for context or reconciliation, never write it, never emit against it. A note that belongs to it is answered in the reply — "this changes FR-4, take it to the PRD session" — and applied nowhere.

**The hand-off.** When a PRD reaches `Ready for specification` the page says so and names the command. Do not start the spec session yourself and do not offer to: the user runs `sw-design-solution <prd path> --editor`, which opens its own session on its own port with its own chat and queue.

When a spec reaches `Ready for implementation` the page shows a banner naming `sw-implement-feature <spec path>`. Say so in one line and do not run it yourself.

Nothing goes to the terminal during a batch beyond what the tools print — the user is reading the page.

## Notes

Read `reference/notes.md` before the first `poll`: status tags, helper-agent silence, per-document session state, the install folder and `--root`, the offline diagrams.
