# Readiness and report

Entered at step 5, after the clarification loop settles. Decides how confidence is scored, what gets written, and what the step 6 report contains.

### 5. Score and write

Apply `reference/confidence-rubric.md` in this skill's directory. Fill the meta table and §13 — **Weakest dimension** is one sentence, max 25 words, naming the gap and what closes it; the run narrative belongs only in the report, never §13. Status: `In progress` below 90%; `Ready for specification` at 90%+ **and** no open §11 question — absolute, every question changes requirements. That exact string is load-bearing: the Specs Editor's PRD page renders its "Ready for Technical Specification" banner off it, so do not reword it and do not invent a third status.

Write the file. In continue mode, update `Updated`, `Confidence`, `Status` and §13; append to §12.

### 5.5 Continue below the threshold

Chat runs only: skip under `--editor-session` (*Editor mode* has its own rule) and when the run is unattended or the user asked for no questions.

Under 90%, do not go to step 6 yet. For each dimension under 100, weakest first, close its gap in this same run:

- **Requirements gap** that passes the ask/don't-ask test: ask it per *Clarification loop*.
- **Missing check** (consistency probes, stock lookup, §9): run it now and anchor the findings. A conflict becomes a question.
- **Missing text** (`_TBD_`, a missing acceptance criterion) that known answers already settle: write it now. If they do not settle it, ask.

Then re-score from the file and repeat. A progress summary is not a reason to end the turn. The turn may end only when:

1. the PRD is at 90% or more; or
2. questions for the user are open and visible in chat, and every check that does not depend on them is done; or
3. no question, check or edit can raise any dimension. Then the report says why, per dimension.

Never invent a question only to raise the number.

### 6. Report

Five lines, no more (six with an architect), each one line:
- path written
- confidence %, status and open §11 questions `<count>`, as written in the file
- what changed this run (continue mode)
- remaining gap costing most confidence, or `none`
- a split recommendation, phrased as a question, only if guidelines warrant one
- `Architect consulted: <topic> — <one-line verdict>`, only if spawned this run
- once the status is `Ready for specification`, always, as the last line: `Next: sw-design-solution <prd path>` (in editor mode add ` --editor`; in Codex write it as `$sw-design-solution <prd path>`). It states what the user runs next. This skill never starts it itself

Never paste the PRD body back into chat.
