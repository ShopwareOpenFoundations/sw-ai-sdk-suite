# SW AI SDK suite

Work in this repository is SDK work: the two units at the root (the harness, which carries the Specs Editor and the Tender Discovery Tool, and the KB factory), the root `.claude/` tooling (`ah-*`, `kb-factory-*`, `kb-verify-*`) and `specs/`.

The checkout root is the AH development root. Start every harness, KB-factory and `ah-*` session here.

## Layout

- Edit a unit only in its own folder. `shopware-project/` is installed output and is never edited.
- Gates run per unit from its folder: `npm test`, plus `npm run gen:check` and `node scripts/check-pack.mjs` (harness; its `npm test` runs the editors' suites too), `npm run typecheck` (KB factory).
- Shopware work runs from a session started inside `shopware-project/`, not here.

## Flows

- Harness changes: the main session writes the brief; `ah-developer` applies it; `ah-reviewer` reviews; `ah-guardian` guards plans.
- Releases run through `ah-release`. Installs into a project run through `ah-rewire`.
- Decisions go into `specs/ah-prd-NNNN-slug.md`, numbered from 0015.

## Rules

- Never commit, tag, release, publish or run live tests. Stop at a green, uncommitted state; the maintainer commits and releases.
- Review fixes are must-fix only. Optional items go to the maintainer to scope.
- Review verdicts are binary: "Not mergeable. N item(s) need a fix." or mergeable; never softened.
- Injected and instrumented prompts are terse imperative bullets or tables, guarded by a caps test.
- Router briefings name KB layers only, with no filesystem fallback; their rules apply only while the KB is available.
- Skills stay markdown-only. One xlsx export script is allowed; ask before adding any other executable.
- No third-party tool names in harness files.
- Uninstall never breaks the Shopware project: keep shared configs (Jest, phpunit, `.gitignore`); less clean beats broken.
- Replies: one statement per line; only chained statements share a line.
