---
title: Specs Editor
parent: Components
nav_order: 3
description: A local page to review a PRD or a tech spec with your coding agent, instead of in a wall of chat.
---

# Specs Editor
{: .no_toc }

Review a PRD or a tech spec on a local page instead of in a wall of chat.
Ships inside the Agentic Harness.
{: .fs-6 .fw-300 }

- npm: inside `@shopware-ag/sw-agentic-harness`, no package of its own
- Source: [`sw-agentic-harness/sw-specs-editor/`](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/tree/master/sw-agentic-harness/sw-specs-editor)

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## What it is

Your coding agent starts a small server on `127.0.0.1` and gives you the URL.
On the page you select any block and attach a note, answer open questions, see
the status of requirements and acceptance criteria, and edit Excalidraw
diagrams. When you send a batch of notes, the agent does the work and posts its
reply back onto the page. Nothing runs until you send something.

**One page, one document.** A path ending in `-spec.md` opens a tech-spec
session, anything else a PRD session. The other document of the pair is
available to the agent read-only. A PRD and its spec are separate sessions, and
both can be open at once.

## Installation

Nothing to install on its own. The editor's code ships in the harness package,
and the installer writes its skill, `sw-specs-editor`, into each coding agent
with the other skills. The installer also writes the harness's exact version
into every editor call of the skills, so a skill and the editor it runs are
always the same version.

The editor is a command group of the harness CLI:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor guide      # the session protocol
npx -y @shopware-ag/sw-agentic-harness@latest sw-specs-editor overview   # every feature, its three phases, the next command
```

You rarely run these yourself: the design skills start and stop the editor.

Requires Node 20.15 or later, like the rest of the harness.

## Use it

Add `--editor` to a design skill:

```text
/sw-design-requirements specs/0007-cart-upsell.md --editor
/sw-design-solution specs/0007-cart-upsell-spec.md --editor
```

`sw-design-solution --editor` on a PRD path opens the matching spec, and
creates it from the template if it does not exist yet.

| Area of the page | What you do |
| --- | --- |
| Overview | Status, confidence, open questions, and the weakest dimension (PRD) or AC coverage and open ADRs (spec) |
| Open questions | Pick an option (one is marked recommended) or type your own answer |
| Annotate | Press `A`, then click a block or highlight text to attach a comment |
| Agent | Chat with the agent; free text counts as a note on this document |
| Queued | Everything not yet sent; **Send** ships it as one batch |
| Diagrams | An Excalidraw canvas for each linked diagram |
| Phase band | Design requirements, Design solution, Implement, with the current phase highlighted |

When a PRD is ready for specification, or a spec is ready for implementation,
the page shows the next command to run.

### What happens when you send

1. The page posts the batch, locks the document and shows **agent working**.
2. The session runs its own design skill on the batch: it applies the answers
   and notes, removes answered questions and rescores the document.
3. The reply lands in the chat with links to the changed blocks.

A long run is never cut off by a timer. If its agent is gone for good,
**Abort run** ends it and applies what you changed in the meantime.

## Where things are written

Session state goes to `var/.sw-agentic-harness/sw-specs-editor/<slug>-prd/` or
`<slug>-spec/` in the project, never to your home directory. Shopware's own
`/var/*` ignore rule keeps it out of git.

The project root is the folder the editor is started in, and it must hold the
installer's lock, `.agents/sw-agentic-harness.lock`. Nothing walks up the
folder tree; `--root` overrides the root. Started anywhere else, the editor
refuses with one message.

The CLI and the server never reach the network. `npx` fetches the package the
first time, and the browser fetches the Excalidraw bundle from a pinned CDN when
you open a diagram; offline, the page shows the stored SVG instead. No
telemetry, and no binding beyond `127.0.0.1`. The server closes about 60
seconds after the page is closed.

## Update and uninstall

- **Update:** the editor moves with the harness. Re-running the installer's
  `install` at `@latest` writes the new version into its skill. See
  [Update](../setup/update.md).
- **Uninstall:** `uninstall` of the harness removes the editor's skill and its
  session folders under `var/.sw-agentic-harness/sw-specs-editor/`. Your PRDs
  and specs stay. See [Uninstallation](../setup/uninstallation.md).
