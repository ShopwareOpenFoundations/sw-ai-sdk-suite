# SW AI SDK suite

Work in this repository is SDK work: the four units at the root, the root `.claude/` tooling (`ah-*`, `kb-factory-*`, `kb-verify-*`) and `specs/`.

- Edit a unit only in its own folder. `shopware-project/` is installed output and is never edited.
- Harness changes go through the `ah-developer` agent; review with `ah-reviewer`; guard plans with `ah-guardian`.
- Gates run per unit from its folder: `npm test`, plus `npm run gen:check` (harness), `npm run check` (Specs Editor, Tender Discovery Tool), `npm run typecheck` (KB factory).
- Shopware work runs from a session started inside `shopware-project/`, not here.
- Never commit, tag or publish without the maintainer; releases run through `ah-release`.
