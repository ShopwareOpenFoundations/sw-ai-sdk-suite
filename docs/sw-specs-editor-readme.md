# Specs Editor — in this repository

The Specs Editor is its own package, in
`sw-specs-editor/`, published as
`@execuro-sw-ecosystem/sw-specs-editor`.

**Everything about the tool — what it does, how to install it, how to use the
page, the command tree, the API and the markdown conventions — is in that
package's own `README.md`.** It is the single source; this file is only the
wiring that is specific to this repository.

## Working on it from here

The package is self-contained. Nothing above its folder is needed to test it:

```sh
cd sw-specs-editor
npm test                      # 71 tests, no dependencies to install
node scripts/check-pack.mjs   # what `npm publish` would ship
```

To drive it against the fixtures without publishing anything, run the CLI by path from `shopware-project/` (the init script copies the fixtures there):

```sh
node ../sw-specs-editor/bin/cli.mjs start --doc specs/0001-cart-upsell-widget.md
```

The skills do not do that — they invoke the published package through a pinned
`npx`, which is what a consumer gets. Use `npm link` if you want the skills to
exercise a local build.

## Its skill is not in this repository

`sw-specs-editor/SKILL.md` ships inside the npm package, which installs it with
`npx -y @execuro-sw-ecosystem/sw-specs-editor@0.1.1 install-skill`. The agentic
harness plugin deliberately does not carry a copy, and
`sw-setup` offers the install as an optional step.
