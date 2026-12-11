# Clarification loop

Interactive by default; skip if unattended or the user asked for no questions — write every gap to §11, stop after step 5.

**One class of question.** Ask only if the answer changes domain modelling, functional behaviour, or acceptance criteria — test: *would requirements differ either way?* No → `(assumed)` marker or leave out, no §11 block. Never ask about wording, ordering, formatting, or anything inferable/technical. **Short and concrete:** one sentence, one decision, no preamble, no "and/or" — split into two, choice not background.

Loop: ask the user with a structured question tool if you have one (Claude Code: `AskUserQuestion`; Codex: `request_user_input`; see *When the question tool does not wait*), up to 4 questions/round, 2–4 options each with a short consequence, ranked by confidence unlocked. Max 3 rounds per pass, rest → §11, asked in the next pass of *Continue below the threshold*. Contradictions with a prior answer, PRD, plugin, or stock Shopware: explicit choice quoting both sides (stock cites sw-product-manager's evidence).

**When the question tool does not wait** (Codex outside Plan mode, where `request_user_input` returns without answers; any host with no question tool, for example Cursor or Copilot). Send all questions of a round together, never one per turn. First finish every check that does not depend on the answers, and save the PRD. Then call the question tool. If it returned no answers, or no tool is listed, also write the same questions with lettered options in the final message, so they are visible in chat, and end the turn. The skill explicitly requires these questions: do not replace them with assumptions. The user's reply, even just "A" or "1B 2A", resumes this skill: anchor the answers, re-score, and run *Continue below the threshold* in `reference/readiness-and-report.md` again, without waiting to be asked.

**Recommended options must be advised — mandatory.** Never mark `(recommended)` on your own judgement; an agent recommends, this skill only records. In editor mode that happens in the run that raises the question — see *Editor mode*, *Advice is part of raising a question*.
- `sw-product-manager` always advises; `sw-shopware-architect` too when options differ in feasibility/platform depth, per *Architect advisor*.
- One batched brief per agent per run, covering every question it advises on — never one spawn per question. PRD path, questions, options verbatim, (architect only) detected version; ask for the option and one-line reason.
- Note form: `[<agent>] <stance>: <reason>`, under its option; the recommended option always has one; a note under the question only when nothing is recommended.
- Disagree → keep `sw-product-manager`'s mark, both notes. Exactly two unadvised states are legal, both written out: `[pm] no recommendation — business preference` (the agent advised and declined) and `[user] raised on the page — advice not requested` (the user's own question, editor mode). A question carrying neither a `(recommended)` option nor one of those notes is a defect, not a state.
- Interactive: identical — a "(Recommended)" option needs the same advice, stated in its consequence line.

**Anchoring answers — mandatory.** Never a quote, Q&A pair, or transcript — rewrite into the PRD's own voice, in the section it belongs:

> "yes but only with a verified email" → §5 gains `FR-7 A guest may submit after confirming email via a one-time link.`; §12 gains `C-3 | Guest access | Allowed, gated by email confirmation | 2026-08-11`

§12 holds one line per resolved decision — topic, decision, date, never the raw question or reply. An answer invalidating existing text: edit it, note the supersession.
