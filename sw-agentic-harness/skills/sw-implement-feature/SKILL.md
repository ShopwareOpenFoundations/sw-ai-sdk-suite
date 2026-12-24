---
name: sw-implement-feature
description: Implement a feature from its technical spec (specs/<id>-slug-spec.md, written by sw-design-solution) following TDD — tests first per acceptance criterion, then the implementation, fixing until every relevant test passes (including that AC's own acceptance/e2e test, run immediately, not deferred), running Shopware's own shopware-cli fixers/static-analysis per AC to conform to Shopware's coding standards as code is written rather than after the fact. Builds ACs group by group per the spec's Parallel groups/Depends on data, fanning out independent ACs to concurrent agent spawns instead of one at a time. Runs sw-verify-feature as its final step to produce a full verification report. Use when asked to implement, build, or code a feature/epic from an existing tech spec.
when_to_use: Trigger phrases — "implement spec 0007", "build this feature", "code the epic-1 spec", "implement the tech spec".
argument-hint: '[specs/<id>-slug-spec.md]'
allowed-tools: Read Write Edit Glob Grep Bash Agent mcp__ShopwareDevKnowledgeBase__list_docs mcp__ShopwareDevKnowledgeBase__grep_docs mcp__ShopwareDevKnowledgeBase__read_doc mcp__ShopwareDevKnowledgeBase__kb_status
---

# sw-implement-feature

> **Names.** Sub-agents and skills are named here without a prefix. When the host lists them with a plugin prefix (`<plugin>:<name>`), call the listed name. Name not found → retry once with the listed name that ends in `:<name>`.

Started in a folder without `.agents/sw-agentic-harness.lock`, stop with one message naming `sw-setup`.

Implement one feature from its technical spec, under TDD, then hand off to full verification.

## Inputs

| Argument | Behaviour |
| --- | --- |
| Path to `specs/<id>-slug-spec.md` | Implement this spec |
| Path to `specs/<id>-slug.md` (a PRD, no spec) | Tell the user to run `sw-design-solution` first — do not improvise a spec |
| Nothing | Ask the user for the spec path |

## Procedure

### 0. Pre-check

**Probe what this run is about to use, never the whole environment.** Check only what the ACs in this run actually need, as file existence — never invoke `sw-setup`, which surveys twelve rows behind an `npx` registry call to answer two or three of them:

| This run has… | Probe |
| --- | --- |
| any AC | `vendor/shopware/core`, plus `vendor/bin/phpunit` for a PHPUnit AC |
| an e2e AC | `tests/acceptance/package.json`, `tests/acceptance/playwright.config.ts`, and `tests/acceptance/.env` defining `APP_URL`, `SHOPWARE_ADMIN_USERNAME`, `SHOPWARE_ADMIN_PASSWORD` |
| an e2e AC | Chromium for Playwright on the host and in the web container, in the folders of the `sw-setup` skill's `reference/rows.md`, section *6. Playwright browsers*. Use the place that has it and reaches the shop (on the host, `APP_URL` set to the published port for that command only), and name it in the report. Stop only when neither has it. Never `npx playwright install --dry-run`: it reaches the network |
| a PHPUnit or Jest AC, **and the target plugin already exists** | in the target plugin: `phpunit.xml.dist`, `tests/TestBootstrap.php`, and `jest.admin.config.js` / `jest.storefront.config.js` only for the surface that AC touches |

**The target plugin does not exist yet, or is new and incomplete:** this is not a missing environment. After the other probes pass, create the skeleton per `reference/plugin-bootstrap.md`, then go on with the first AC in the same run.

An API-only feature never probes Playwright. Anything else missing → stop, tell the user to run `/sw-setup`: it is the one place the environment is fixed, and this skill neither invokes nor repairs it. Never mark an AC `partly` for a missing environment.

**Shopware version — detect once, before spawning anything, never assume** (the first path is also the vendor/ probe above, so read it once): `vendor/shopware/core/composer.json` `version` → `composer.lock` → `composer.json` constraint ("unconfirmed"); PHP from the project runtime (`compose.yaml`, `.ddev/config.yaml`, `Dockerfile`), not the host. State it with evidence in every Agent-tool brief below — implementer spawns, architect escalation, QA e2e runs — so no sub-agent has to re-derive it; a version with no evidence must still be passed on as unconfirmed (e.g. constraint-only), never treated as certain. Unknown → ask the user.


Then work through the reference files in this skill's directory, in order:

| File | When | What it decides |
| --- | --- | --- |
| `reference/plugin-bootstrap.md` | only when the spec's plugin is new and missing or incomplete | the skeleton to create, how to prove it, and when to stop instead |
| `reference/build-order.md` | before spawning any AC | the spec's §3 Parallel groups, the fallback for specs without dependency data, the proven-approach guard, and when to stop a group |
| `reference/delegation.md` | once the build order is known | which agent owns each AC, what every brief must contain, the KB docs rule, the architect escalation path, and what to do when the spec is wrong |
| `reference/ac-loop.md` | once per acceptance criterion | steps 1-5 — test first, implement, conform, confirm (including running that AC's e2e now), scope check — plus the rules on multi-interface ACs, deviating from the spec, and migrations |

You orchestrate; you do not write feature code yourself.

## Completion check

Once every AC in the spec has been implemented (when an AC is blocked because the spec is wrong, skip this check and `sw-verify-feature`, and follow *When the spec is wrong* in `reference/delegation.md`):

1. Verify that every AC has relevant code and a passing test — unit/integration and, where applicable, its e2e scenario already run per-AC in step 4 above — walk the spec's AC list explicitly, do not assume.
2. If any test is not passing, fix the implementation and re-check. Do not report completion with known failing tests.
3. Once all relevant tests pass, run the **`sw-verify-feature`** skill against the same spec path, as the final step of this flow — since every AC's tests (including e2e) already ran during implementation, this is a full-feature audit and cross-check, not the first execution of any test, and it still produces the authoritative pass/not pass/partly report per AC.
4. Never skip or defer `sw-verify-feature` for budget, time, context or cost. If it cannot run, or stops before writing its report, the run is not complete: the first line of the report is `Not complete: sw-verify-feature not run (<reason>)`, followed by what is left, and the feature is never reported as done.

**Status tags.** After an AC's own tests pass, you may mark it in the spec by inserting `[done]` (or `[partly]` when only part of the plan landed) directly after its bold id — `- **AC-2** [done] (FR-3)` — and the same on the matching `- **FR-n**` / `- **AC-n**` line of the PRD. Edit that line only; touch nothing else in either document. The one exception is the spec finding written per *When the spec is wrong* in `reference/delegation.md`. The Specs Editor and `sw-verify-feature` read and preserve these tags.

**No verification loop.** If the report is not fully verified, fix only what it names as a real defect, then run `sw-verify-feature` once more. A test that fails there but passes when re-run alone under the test-run lock is interference, not a defect: change no code for it. After the second run, stop and report whatever it says, with the open items; never start a third run on your own.

## Report

After `sw-verify-feature` completes, relay its report to the user. Do not produce a second, separate summary — `sw-verify-feature`'s report is the source of truth for completion status. A run that ends with blocked ACs reports per *When the spec is wrong* instead; a run without the verification report reports per step 4 above, never as complete.
