# Clarification loop

Entered when a gap changes architecture, data model, or test strategy. Decides when and how to ask the user, and how answers are anchored into the spec.

### 6. Clarification loop

Interactive by default. Unattended/no-questions → write gaps into **Open Questions**, stop after step 4.

Ask only if the answer changes architecture, data model, or test strategy, or if it is a user choice under *Choice audit* that is not about what users see in `reference/readiness-and-report.md`; otherwise `(assumed)`, no §6 block. Every open question blocks readiness. One sentence, one decision, no preamble; split "and/or".

Loop: ask the user with a structured question tool if you have one (Claude Code: `AskUserQuestion`; Codex: `request_user_input`; see *When the question tool does not wait*), ≤ 4 questions/round, 4 options each with a consequence, one recommended. Rank by unblock impact. Max 3 rounds per pass; rest → **Open Questions**, asked in the next pass of *Continue below the threshold*.

**When the question tool does not wait** (Codex outside Plan mode, where `request_user_input` returns without answers; any host with no question tool, for example Cursor or Copilot). Send all questions of a round together, never one per turn. First finish every check that does not depend on the answers, and save the spec. Then call the question tool. If it returned no answers, or no tool is listed, also write the same questions with lettered options in the final message, so they are visible in chat, and end the turn. The skill explicitly requires these questions: do not replace them with assumptions. The user's reply, even just "A" or "1B 2A", resumes this skill: anchor the answers, re-score, and run *Continue below the threshold* in `reference/readiness-and-report.md` again, without waiting to be asked.

**Recommended options must be advised — mandatory.** Never mark `(recommended)` on your own judgement; an agent recommends, this skill only records. `sw-shopware-architect` advises; `sw-product-manager` too where an option turns on stock Shopware behaviour. One batched brief per agent per run covering every question it advises on — never one spawn per question: spec path, questions and options verbatim, version + evidence; ask for the option and a one-line reason. Note form `[<agent>] <stance>: <reason>` under its option; the recommended option always has one. Disagree → keep the architect's mark, both notes. Advised and declined → no mark, `[architect] no recommendation — project preference`. **Exception:** `[adr]` and `[gate]` blocks carry pre-canned options and need no spawn. In editor mode the advice happens in the run that raises the question — see *Editor mode*.

**Anchoring — mandatory.** Never a quote/transcript — rewrite into the spec's own voice, plus one **Decision Log** line (topic, decision, date). Answer invalidates existing text → edit it, log the supersession.
