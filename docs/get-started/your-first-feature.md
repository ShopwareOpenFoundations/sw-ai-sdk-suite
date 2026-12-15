---
title: Your first feature
parent: Get started
nav_order: 2
description: Take one feature from a briefing to tested code and a wiki page, step by step.
---

# Your first feature
{: .no_toc }

Take one feature from a short briefing to tested, verified code and a page in
the project wiki. This is the loop you will run every day.
{: .fs-6 .fw-300 }

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## Before you start

- The SDK is installed and `sw-setup` shows every row ticked. If not, see the
  [Quick start](quick-start.md).
- Your Shopware dev environment is running (`shopware-cli project dev`).
- You have a feature in mind and, ideally, its ticket key from your tracker.

## The loop

![One feature, from briefing to wiki page](../assets/diagrams/feature-flow.svg)

| Step | Skill | You get | Ready when |
| --- | --- | --- | --- |
| 1. Requirements | `sw-design-requirements` | The PRD: what and why | Status `Ready for specification` (confidence 90% or more) |
| 2. Solution | `sw-design-solution` | The tech spec: how, with a test plan per AC | Status `Ready for implementation` (5 of 5 criteria) |
| 3. Implement and verify | `sw-implement-feature` | Code and tests, then a verification report | Every AC `pass` in the report |
| 4. Document | `sw-document-feature` | A page in the project wiki | The page is written |

Each step tells you the next command when it is done. You can stop after any
step and continue later: pass the same file again and the skill picks up where
it left off.

### How to start a skill

Start a skill explicitly, with the prefix of your coding agent. A plain
message that only mentions the skill's name may or may not start it.

| Coding agent | Type |
| --- | --- |
| Claude Code | `/sw-design-requirements ...`; from the plugin also `/sw:sw-design-requirements ...` |
| Codex | `$sw-design-requirements ...` |
| GitHub Copilot, Cursor | Ask for it by name in the chat, for example "run the sw-design-requirements skill on ..." |

The examples in this documentation use the Claude Code form. In Codex, replace
`/` with `$`.

## Step 1. Write the requirements

Give the skill your briefing: a sentence, a pasted ticket or a file.

```text
/sw-design-requirements Customers can see the expected delivery date on the product page, based on stock and the shipping method.
```

What happens:

1. **The ID.** The agent asks for the ticket key, for example `SHOP-412`. It
   becomes the start of every file name for this feature. Without a ticket it
   uses the next free number, such as `0008`.
2. **Research.** A product-manager sub-agent checks what stock Shopware already
   does, in the [Dev Knowledgebase](../components/knowledge-base.md) and in
   `vendor/`, and what your plugins in `custom/` already cover.
3. **Draft.** The agent writes `specs/SHOP-412-delivery-date.md`: goal, scope,
   functional requirements (FR) and acceptance criteria (AC).
4. **Questions.** For every gap that changes the requirements, it asks you a
   question, with options and one marked as recommended. Answer in the chat.
5. **Score.** It scores the PRD and keeps asking until it reaches 90%, or until
   a question is waiting for you.

{: .note }
The PRD is about **what** and **why** only. If you mention a technical decision,
the agent records it in the PRD's "Early Tech Decisions" section and leaves the
design for step 2.

When the PRD is ready, the last line of the report is the next command:

```text
Next: sw-design-solution specs/SHOP-412-delivery-date.md
```

Run it with your agent's prefix, as in the next step.

## Step 2. Design the solution

```text
/sw-design-solution specs/SHOP-412-delivery-date.md
```

What happens:

1. The agent detects your Shopware version and reads the relevant guidelines
   from the knowledge base.
2. An architect sub-agent designs the solution and a QA sub-agent plans the
   tests: for every acceptance criterion, an implementation plan and an
   end-to-end test.
3. The agent writes `specs/SHOP-412-delivery-date-spec.md`. The PRD is never
   changed in this step.
4. It asks you about choices that are really yours, for example two equally
   valid ways to store the data. A business question goes back to the PRD.
5. A decision that affects the whole project can become an **ADR** file,
   `specs/SHOP-412-delivery-date-adr-<topic>.md`. While it is `proposed`, the spec
   cannot be ready: accept or reject it in the chat.
6. The spec is ready when all 5 readiness criteria are met.

```text
Next: sw-implement-feature specs/SHOP-412-delivery-date-spec.md
```

### Prefer a page to the chat?

Add `--editor` to step 1 or 2 to review the document on a local page: select a
block, attach a note, pick answers, then send them to the agent in one batch.
See [Specs Editor](../components/specs-editor.md).

```text
/sw-design-requirements specs/SHOP-412-delivery-date.md --editor
```

## Step 3. Implement and verify

```text
/sw-implement-feature specs/SHOP-412-delivery-date-spec.md
```

You mostly watch this step. The agent orchestrates and does not write the
feature code itself:

1. It checks that what this feature needs exists (`vendor/`, the test setup,
   Playwright for end-to-end tests). If something is missing, it stops and tells
   you to run `sw-setup`.
2. If the spec's plugin does not exist yet, it creates the plugin skeleton
   first.
3. For each acceptance criterion it hands the work to the matching developer
   sub-agent (storefront, PHP backend or administration): **test first**, then
   the code, then Shopware's own fixers and static analysis, then the AC's
   end-to-end test. Independent ACs run in parallel.
4. It marks each finished AC as `[done]` in the spec and the PRD.
5. When every AC passes, it runs **`sw-verify-feature`**: three verifiers in
   parallel check the tests, the architecture and the code quality.

The result is `specs/SHOP-412-delivery-date-verification.md`, with `pass`,
`partly` or `not pass` for every AC. If something does not pass, the agent
fixes the real defects and verifies once more, then stops and reports. It never
loops on its own.

You can re-run the verification at any time, for example after a manual change:

```text
/sw-verify-feature specs/SHOP-412-delivery-date-spec.md
```

## Step 4. Document the feature

```text
/sw-document-feature specs/SHOP-412-delivery-date-spec.md
```

The agent first checks that the feature is really built, in `custom/` and
`vendor/`. Then it writes one page per surface (`storefront/` or
`administration/`) under `docs/project-wiki/`, and promotes accepted ADRs into
the wiki. It does not copy code: it points to paths and explains decisions.

The first time, if the wiki does not exist yet, it asks a few questions and
creates it.

## Where do I stand?

```text
/sw-feature-status
```

One read-only table: every feature, the progress of its three phases and the
next command to run.

## What you decide, what the agent does

| You | The agent |
| --- | --- |
| Give the briefing and the ticket key | Researches stock Shopware and your plugins |
| Answer the questions on scope and behaviour | Writes and scores the PRD |
| Pick between real technical alternatives, accept or reject ADRs | Designs the solution and the test plan |
| Start implementation | Writes tests and code, runs linters and tests, verifies |
| Review the code and the reports, commit | Documents the feature in the wiki |

The skills do not commit, push or open pull requests. Review the
changes and commit them as you always do, including the files in `specs/`.

## Files for one feature

| File | Written by |
| --- | --- |
| `specs/<id>-<slug>.md` | `sw-design-requirements` (the PRD) |
| `specs/<id>-<slug>-spec.md` | `sw-design-solution` (the tech spec) |
| `specs/<id>-<slug>-adr-<topic>.md` | `sw-design-solution`, only for project-wide decisions |
| `specs/<id>-<slug>-verification.md` | `sw-verify-feature` |
| `docs/project-wiki/...` | `sw-document-feature` |

New to these words? See the [Glossary](../reference/glossary.md).
