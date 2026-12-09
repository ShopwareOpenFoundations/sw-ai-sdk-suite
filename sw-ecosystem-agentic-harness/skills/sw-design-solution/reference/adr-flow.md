# ADR flow (project-wide architecture decisions)

Entered before finalizing, when a decision affects the project as a whole rather than one feature. Decides how such decisions are detected, extracted into ADR files, and gated at readiness.

Markers: `[potential ADR]` (candidate) → `[adr] <path>` (extracted) | `[decision]` (kept, + `[architect]` if sourced there). `[adr]` is what `sw-document-feature` consumes — never vary it.

| Step | What happens |
| --- | --- |
| **1. Detect** | Architect brief's extra output: **ADR candidates** — only if it changes the *project as a whole* (runtime component/service, cross-extension framework/tool/convention, deployment topology, shared data model/integration contract). Feature-confined → `[decision]`, expect zero usually. Per candidate: title, one-line "why", decision(s) covered, logged `[potential ADR]`. Only detection source; re-runs only when re-spawned for an overturned decision. |
| **2. Ask** | One call to a structured question tool if you have one (Claude Code: `AskUserQuestion`; Codex: `request_user_input`, per *When the question tool does not wait* in `reference/clarification-loop.md`), one question/candidate (max 4), two options: **Extract as ADR** / **Keep inside the spec**, outside step 6's budget. No ADR without explicit Extract; kept candidates aren't re-asked. |
| **3. Extract/Keep** | Extract → `specs/<id>-slug-adr-<kebab-topic>.md` from `reference/adr-template.md`: `status: proposed`, `id: ADR-<id>-<kebab-topic>`, `prd`/`spec` paths, `area`, `owner: _TBD_`, `decision_needed_by: _TBD_`; Decision Log → `[adr] <path>` + summary. Keep → `[decision]` (+ `[architect]`); log `<topic> \| kept inside spec (user, YYYY-MM-DD)`. |
| **4. Depend** | First Extract adds a **Dependencies** table (`\| ADR \| Status \| Blocks readiness \|`). Re-read each ADR's `status` in continue mode; missing under `specs/` → check `docs/project-wiki/adr/` by `id` (found → `accepted (docs)`; else `missing`, blocks). Only humans decide `status`: this skill writes it only on the user's explicit answer, per *Accepting in chat*. |
| **5. Gate** | `proposed`/`rejected` row blocks readiness (step 7). Show every open ADR per *Accepting in chat*; ask once: **Accept** vs **Wait (Recommended)** vs **Override**. Unanswered → *In progress*; override → granted, logged `readiness overridden with open ADR(s) <ids> (user, YYYY-MM-DD)`. ADR files under `specs/` are WIP; once `accepted`/built, `sw-document-feature` promotes them into `docs/project-wiki/adr/`; this skill never writes into `docs/`. |

## Accepting in chat

The user must be able to decide on an ADR without opening the file or leaving the session, and without remembering what it was about. **Every run that ends with an ADR still `proposed` closes with this recap**, in the user's language, one entry per open ADR, also when the ADR comes from an earlier run:

```
ADRs waiting for your decision: <n>

1. <Title> (<ADR id>)
   What it is about: <one or two plain sentences: the topic and why it came up>
   Proposed decision: <one sentence with the concrete values: names, folders, tools>
   If accepted: <what it commits the project to>. Alternative: <main other option>
   File: <path>

Reply for each: accept, wait, or override. Example: "1 accept, 2 wait".
```

**Accept**: the decision becomes a project rule. Already accepted ADRs are not listed. Never replace the recap with a count, an ID or a link alone.

On an explicit **Accept** for a named or numbered ADR: set `status: accepted` in the front matter and in the body's Status line, add a history row `YYYY-MM-DD | user | Accepted in chat`, update the **Dependencies** row to `accepted` / `No`, log it in §5 with `(user, YYYY-MM-DD)`, delete the `[gate]` block, then re-evaluate §7. **Extract** is not acceptance, and neither is a general "ok" when the question did not show the decision. If the user says someone else must approve it, keep `proposed`.
