# Third-party notices

`@shopware-ag/sw-agentic-harness` has **zero runtime
dependencies**. One third-party file is vendored into the published package
and shared by the Specs Editor and the Tender Discovery Tool, and one library
is fetched by the Specs Editor's page in the browser.

## Vendored

### marked

`third-party/marked/marked.min.js` — marked v15.0.12, MIT License,
Copyright (c) 2011-2025 Christopher Jeffrey.
<https://github.com/markedjs/marked>

Vendored unchanged from
`https://cdnjs.cloudflare.com/ajax/libs/marked/15.0.12/marked.min.js`.
The full licence text is in `third-party/marked/LICENSE-marked.txt`. Both
editors' servers serve this one file at `/page/vendor/marked.min.js`.

## Fetched by the browser, not bundled

### Excalidraw

The Specs Editor's diagram editor loads `@excalidraw/excalidraw` from a pinned
esm.sh URL when the user opens a diagram. It is **not** part of this package and
is never fetched by the CLI or the server. Offline, the page renders the
diagram's stored SVG instead. Excalidraw is MIT licensed,
Copyright (c) 2020 Excalidraw. <https://github.com/excalidraw/excalidraw>
