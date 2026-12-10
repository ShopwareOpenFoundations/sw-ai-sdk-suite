# Tender Discovery Tool — in this repository

The Tender Discovery Tool is its own package, in
`sw-tender-discovery-tool/`, published as
`@execuro-sw-ecosystem/sw-tender-discovery-tool`.

**Everything about the tool — what it does, how to install it, how to use the
page, the command tree, the xlsx import and export, and the API — is in that
package's own `README.md`.** It is the single source; this file is only the
wiring that is specific to this repository.

## Working on it from here

The package is self-contained. Nothing above its folder is needed to test it:

```sh
cd sw-tender-discovery-tool
npm test                      # 193 tests, no dependencies to install
npm run check                 # the suite plus both release gates
```

To drive it against the fixtures without publishing anything, run the CLI by path from `shopware-project/` (the init script copies the fixtures there):

```sh
node ../sw-tender-discovery-tool/bin/cli.mjs start \
  --doc specs/rfp-0001-hartmann-industriebedarf-replatforming.xlsx
```

The skills do not do that — they invoke the published package through a pinned
`npx`, which is what a consumer gets. Use `npm link` if you want the skills to
exercise a local build.

Needs Node >= 20.15: `export --xlsx` uses `zlib.crc32` to write the response
workbook. Everything else runs on Node 20.

## Its skill is not in this repository

`sw-tender-discovery-tool/SKILL.md` ships inside the npm package, which installs
it with `npx -y @execuro-sw-ecosystem/sw-tender-discovery-tool@0.1.0
install-skill`. The agentic harness plugin deliberately does not carry a copy,
and `sw-setup` offers the install as an optional step.

That skill drives the **page**. The tender **method** — classification, the
three-point estimate, the assumption catalogue, the confidence rubric, the
response rules — stays in the plugin's `sw-discover-tender` skill, where it is
reviewable in a diff. The two are deliberately separate.

## Session and working state

- `specs/.editor/<slug>/` — session state (chat, batches, import snapshot).
  Gitignored.
- `specs/.rfp/<slug>/` — `sw-discover-tender`'s own working files. Gitignored.
- `<source dir>/<basename>/*.csv` and `import-map.json` — the normalised source
  the analysis reads. **Committed on purpose**; do not add them to `.gitignore`.
