# Readiness and report

Entered every run, after drafting and the clarification loop. Decides the §7 confidence score and what the step 8 report contains.

### 7. Readiness

Evaluate §7 criteria (C-1…C-5) every run, set `Confidence` = met/5 as a percentage, written `NN%` in the meta table (3/5 is `60%`). The Specs Editor reads that cell as a percentage, so the report states the same number. 5/5 → **Ready for implementation**; else **In progress**, report names the first unmet criterion. Copy the criterion texts from the template verbatim, never reword them.

**Choice audit, before C-5 is marked met, every run, continue mode included, except an editor *Light batch* (`reference/editor-mode.md`).** 5/5 means there is nothing left to ask the user. Go through every §2 and §5 decision and every visible placement in §3. A decision is a **user choice** when at least two options work on the installed version, meet the PRD and respect the guidelines, and they differ in one of these:

- the data model (for example a Shopware custom field or a plugin-owned table);
- cost to build, maintain or upgrade, in a way the user would notice;
- what staff or shoppers see, or where they see it: never a §6 question, this skill answers how, never what; flag it per step 8 line 5;
- a convention later work will follow (for example the vendor prefix and folder of the project's first plugin). This one goes through *ADR flow*.

A user choice is settled only by the PRD, an accepted ADR, an existing project convention, or an answer from the user logged in §5 with `(user, YYYY-MM-DD)`. An `[architect]` recommendation alone does not settle it: it becomes the `(recommended)` option of a question. Any unsettled user choice that is not about what users see goes to §6, so C-5 fails, and is asked per *Clarification loop*; one about what users see leaves C-5 unmet until the PRD settles it (§7.5 end condition 3, closed by the PRD session). When only one option is valid, write in the §2 trade-offs which alternative was rejected and why, and do not ask.

No readiness while a **Dependencies** row is `proposed`/`rejected` unless overridden — *ADR flow* sub-step 5.

### 7.5 Continue below the threshold

Chat runs only: skip under `--editor-session` (*Editor mode* has its own rule) and when the run is unattended or the user asked for no questions.

Below 5/5, do not go to step 8 yet. For each unmet criterion, sort what is missing and act on it in this same run:

- **Agent check** (anything the code, the KB or a throwaway check can answer): do it yourself now, per *Research and evidence* rule 4 (a compile/register check whose artifact is deleted). The architect and QA agents only report, so the main session runs the check. Anchor the result in the spec. Never present a check as a question to the user.
- **Finding from implementation** (a §5 line tagged `[implementation]` whose §2 decision still carries the unverified marker of *Research and evidence* rule 3): treat it first. Re-spawn the architect with the finding, replace the decision, keep the failing test as its proof, and update every AC that used it. Keep the `[done]` tags of ACs the change does not touch. List in the report the code already written that must change.
- **User decision** (a real choice between options that changes architecture, data model or test strategy): ask it per *Clarification loop*.
- **Missing text** (`_TBD_`, a plan or citation that can be written from known facts): write it now.

Then re-evaluate §7 and repeat. A progress summary is not a reason to end the turn. The turn may end only when:

1. the spec is 5/5; or
2. questions for the user are open and visible in chat, and every check that does not depend on them is done; or
3. no question, check or edit can close any remaining criterion before implementation. Then the report names each such criterion, why it cannot close now, and what closes it.

Do not repeat a check that already failed for the same reason. Tests of the feature's own code belong to `sw-implement-feature`: plan them in §3, do not build the feature here to prove them.

### 8. Report

Seven lines: path written; status, confidence `NN% (N/5)` exactly as the meta table states it, open §6 questions `<count>`, `Open ADRs: <n>` or `none`; what changed (continue mode); first unmet §7 criterion or top open question, or `none`; any PRD-level inconsistency flagged this run, including a choice about what users see (`sw-design-requirements <prd path>`), or `none`; `Agents: architect <consulted/not>: <headline>; QA <consulted/not>: <N> tests/<M> ACs`; `Timing: step 3 m:ss · agents m:ss · merge+write m:ss · total m:ss`.

With an open ADR, the recap in *Accepting in chat* (`reference/adr-flow.md`) follows the seven lines, always.

**Next step, always the last line of the message:**
- status `Ready for implementation`: `Next: sw-implement-feature <spec path>` (in Codex write it as `$sw-implement-feature <spec path>`). This also applies when the run only recorded an answer or an ADR acceptance. It states what the user runs next. This skill never starts it itself.
- any other status: never name `sw-implement-feature`. Say what the user has to answer or decide to move on.

Never paste the spec body back into chat; never edit the source PRD.
