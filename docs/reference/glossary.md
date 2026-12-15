---
title: Glossary
parent: Reference
nav_order: 2
description: The words the Shopware AI SDK skills use in their documents and reports.
---

# Glossary

The words you will meet in the skills' documents and reports.

| Term | Meaning |
| --- | --- |
| **AC** (acceptance criterion) | One testable condition a feature must meet, written as Given/When/Then. Numbered `AC-1`, `AC-2`... Each AC gets its own tests |
| **ADR** (architecture decision record) | A file that records one decision affecting the whole project, such as a storage strategy. `proposed` until you accept it, then promoted to the project wiki once built |
| **Briefing** | Your starting point for a feature: a sentence, a ticket, a file, notes or screenshots |
| **Coding agent** | The AI tool you work in: Claude Code, OpenAI Codex, GitHub Copilot or Cursor |
| **Confidence** | How complete a document is. For a PRD, a weighted score in percent; ready at 90%. For a spec, the share of its 5 readiness criteria that are met; ready at 5 of 5 |
| **Conflict** | The installer found a file it did not write at a path it wants. It leaves the file alone and tells you how to resolve it |
| **Continue mode** | Running a design skill on an existing document. It keeps the ID and moves the document forward |
| **Drift** | You edited a file the installer wrote. The installer leaves it alone from then on |
| **Editor mode** | Working on a PRD, spec or tender on a local page instead of in the chat, with `--editor` |
| **Entry file** | The instructions file a coding agent reads at the start of every session: `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md` |
| **FR** (functional requirement) | One sentence describing a behaviour the feature must have. Numbered `FR-1`, `FR-2`... |
| **ID** | The feature's identifier, from your ticket key (`SHOP-412`) or the next free number (`0008`). It starts every file name of the feature and never changes |
| **Knowledge base, KB** | The Dev Knowledgebase MCP server: Shopware's documentation, rewritten for agents |
| **Lock file** | `.agents/sw-agentic-harness.lock`: what the installer wrote and the target agents, so it can update or remove exactly that. Committed with the project |
| **MCP server** | A tool server your coding agent starts to get extra abilities, here the knowledge base and the Playwright browser |
| **OOTB / Extend / Custom** | How a requirement is met: by stock Shopware out of the box, by extending an existing plugin, or by new code |
| **PRD** (product requirements document) | The what and the why of one feature, in business language. `specs/<id>-<slug>.md` |
| **Project wiki** | Your project's own documentation in `docs/project-wiki/`, written by `sw-document-feature` |
| **Readiness table** | The checklist `sw-setup` prints, one line per part of the environment |
| **Recommended option** | The answer the agent advises for a question, with its reasons. You can always pick another or write your own |
| **Router** | The short block the installer adds to each entry file: which source answers which kind of question |
| **Skill** | A procedure your coding agent follows, invoked by name: `sw-design-requirements`, `sw-setup`... |
| **Spec, tech spec** | The how of one feature: architecture, data, an implementation plan and tests for every AC. `specs/<id>-<slug>-spec.md` |
| **Sub-agent** | A specialist agent a skill delegates to, such as `sw-shopware-architect` |
| **Surface** | Where a feature shows: `storefront` or `administration`. The wiki has one page per surface |
| **Tender** | A client's RFI, RFP or RFQ. `sw-discover-tender` turns it into confirmed Shopware scope |
| **Verification report** | `specs/<id>-<slug>-verification.md`: `pass`, `partly` or `not pass` for every AC |
