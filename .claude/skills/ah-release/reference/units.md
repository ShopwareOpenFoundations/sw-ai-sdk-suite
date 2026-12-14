# The releasable units

One row per unit. Folders are relative to this repository's root; version-file paths and commands are relative to the unit folder. A unit not listed here is not releasable by `ah-release`.

## sw-agentic-harness

- **Folder:** `sw-agentic-harness`
- **Tag prefix:** `harness` (tag `harness-v<x.y.z>`)
- **Package:** `@shopware-ag/sw-agentic-harness`
- **Version files:** `package.json`, `plugin.json`, `.claude-plugin/plugin.json`, `../.claude-plugin/marketplace.json` (the repository-root file, `metadata.version` — no test asserts this one, so check it by hand)
- **Self-pins:** `@<version>` occurrences across `skills/**/SKILL.md`, `skills/**/reference/*.md` — none for the editors: their skills carry the placeholder the installer fills with this version
- **Generator:** `npm run gen` regenerates the adapters, the router hook script and the Cursor rule; none embeds the version, so the bump needs no regeneration
- **Version check:** `npm run gen:check` (proves the generated files match their sources) and `node --test test/content.test.mjs` (asserts `plugin.json` and `.claude-plugin/plugin.json` agree with `package.json`)
- **No `check-version.mjs` exists here**, and no test covers the repository-root `../.claude-plugin/marketplace.json` or the skill pins — the grep in step 3c is the only check for those
- **Contains:** `sw-specs-editor/` and `sw-tender-discovery-tool/`, released with this unit under `harness-v*`; their folders have no `package.json`, tag, version, CHANGELOG or README of their own; their history is in the harness `CHANGELOG.md`, "Editor history"
- **Cross-pins it owns:** the KB pin in `project/config/mcp-servers.json` (`@shopware-ag/sw-dev-knowledge-base-mcp@<x.y.z>`, in `package` and `args`). In step 1, take the newest `kb-v*` tag's version and run `npm view @shopware-ag/sw-dev-knowledge-base-mcp@<version> version`; no match → the harness is **blocked** ("push kb-v<version> and let it publish first") and never offered. In step 3a, write that checked version into the pin.

## sw-dev-kb-factory

- **Folder:** `sw-dev-kb-factory`
- **Tag prefix:** `kb` (tag `kb-v<x.y.z>`)
- **Package:** `@shopware-ag/sw-dev-knowledge-base-mcp`
- **Version files:** `package.json`, `src/server.ts` (`SERVER_VERSION`, hand-maintained — the bundle cannot read `package.json` at runtime), `server.json` (`version` **and** `packages[0].version`), `package-lock.json`, and the tracked bundle `dist/server.js`, which carries `SERVER_VERSION` inlined
- **Build:** `npm run build` after editing `src/server.ts`, so `dist/server.js` carries the new version; commit it with the rest
- **Self-pins:** none; the harness pins it, so a KB release alone leaves the harness pin behind until the next harness release (report that under the status table)
- **Version check:** `node --test --import tsx test/version.test.ts` — proves `package.json`, `src/server.ts` and both `server.json` fields agree. Do not run `npm test`: it builds the bundle and includes cold-start timing tests that fail on a loaded machine and have nothing to do with the release.
