# The releasable units

One row per unit. Folders are relative to this repository's root; version-file paths and commands are relative to the unit folder. A unit not listed here is not releasable by `ah-release`.

## sw-ecosystem-agentic-harness

- **Folder:** `sw-ecosystem-agentic-harness`
- **Tag prefix:** `harness` (tag `harness-v<x.y.z>`)
- **Package:** `@execuro-sw-ecosystem/sw-ecosystem-agentic-harness`
- **Version files:** `package.json`, `plugin.json`, `.claude-plugin/plugin.json`, `../.claude-plugin/marketplace.json` (the repository-root file, `metadata.version` — no test asserts this one, so check it by hand)
- **Self-pins:** `@<version>` occurrences across `skills/**/SKILL.md`, `skills/**/reference/*.md`
- **Generator:** `npm run gen` regenerates the adapters, the router hook script and the Cursor rule; none embeds the version, so the bump needs no regeneration
- **Version check:** `npm run gen:check` (proves the generated files match their sources) and `node --test test/content.test.mjs` (asserts `plugin.json` and `.claude-plugin/plugin.json` agree with `package.json`)
- **No `check-version.mjs` exists here**, and no test covers the repository-root `../.claude-plugin/marketplace.json` or the skill pins — the grep in step 3c is the only check for those
- **Cross-pins it owns:** none — the editors and the knowledge base are invoked as `@latest` throughout `skills/**`, so a companion release needs no change here

## sw-dev-kb-factory

- **Folder:** `sw-dev-kb-factory`
- **Tag prefix:** `kb` (tag `kb-v<x.y.z>`)
- **Package:** `@execuro-sw-ecosystem/sw-dev-knowledge-base-mcp`
- **Version files:** `package.json`, `src/server.ts` (`SERVER_VERSION`, hand-maintained — the bundle cannot read `package.json` at runtime), `server.json` (`version` **and** `packages[0].version`), `package-lock.json`, and the tracked bundle `dist/server.js`, which carries `SERVER_VERSION` inlined
- **Build:** `npm run build` after editing `src/server.ts`, so `dist/server.js` carries the new version; commit it with the rest
- **Self-pins:** none; consumers reach it as `@latest`
- **Version check:** `node --test --import tsx test/version.test.ts` — proves `package.json`, `src/server.ts` and both `server.json` fields agree. Do not run `npm test`: it builds the bundle and includes cold-start timing tests that fail on a loaded machine and have nothing to do with the release.

## sw-specs-editor

- **Folder:** `sw-specs-editor`
- **Tag prefix:** `specs-editor` (tag `specs-editor-v<x.y.z>`)
- **Package:** `@execuro-sw-ecosystem/sw-specs-editor`
- **Version files:** `package.json`
- **Self-pins:** `skills/sw-specs-editor/SKILL.md` (`allowed-tools`, `metadata.package`, prose commands), `README.md`
- **Version check:** `node scripts/check-version.mjs` only — not `npm run check`, which also runs the tests and the pack check.
- **Cross-pin follow-up:** none — the harness plugin invokes this package as `@latest` in the design skills' `allowed-tools` and prose, so the release is picked up on the next run.

## sw-tender-discovery-tool

- **Folder:** `sw-tender-discovery-tool`
- **Tag prefix:** `tender-tool` (tag `tender-tool-v<x.y.z>`)
- **Package:** `@execuro-sw-ecosystem/sw-tender-discovery-tool`
- **Version files:** `package.json`
- **Self-pins:** `skills/sw-tender-discovery-tool/SKILL.md` (`allowed-tools`, `metadata.package`, prose commands), `README.md`
- **Version check:** `node scripts/check-version.mjs` only — not `npm run check`.
- **Cross-pin follow-up:** none — the harness plugin invokes this package as `@latest` across `skills/sw-discover-tender/**`, so the release is picked up on the next run.
