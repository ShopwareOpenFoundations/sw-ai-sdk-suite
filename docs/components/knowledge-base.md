---
title: Dev Knowledgebase
parent: Components
nav_order: 2
description: A read-only, offline MCP server that lets a coding agent browse a curated Shopware developer and merchant knowledge base.
---

# Dev Knowledgebase
{: .no_toc }

A read-only, offline MCP server that lets a coding agent `ls`, `grep` and `cat`
a curated Shopware knowledge base without leaving its session.
{: .fs-6 .fw-300 }

- npm: `@shopware-ag/sw-dev-knowledge-base-mcp`
- MCP Registry: `io.github.ShopwareOpenFoundations/sw-dev-knowledge-base-mcp`
- Source: [`sw-dev-kb-factory/`](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/tree/master/sw-dev-kb-factory) in the SDK suite

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## What it is

The corpus ships inside the package, so the server needs no network at
runtime, no API key and no index: it is a filesystem view over plain Markdown.
It writes nothing and opens no network connection.

In the SDK, the [Agentic Harness](agentic-harness.md) installer registers it
in every coding agent as the `ShopwareDevKnowledgeBase` MCP server. The router
block and the research hook tell the agents to look up stock Shopware behaviour
here before they read or write code.

## What is in the corpus

`wiki/platform/` is a retrieval-oriented rewrite of Shopware's official
documentation:

- developer documentation for Shopware 6.6 and 6.7;
- merchant and functional documentation;
- topic hub pages, curated per-version guideline files and a synonyms index.

It is addressed by path: version and document type are folders
(`platform/dev/6.7/...`, `platform/func/...`), never parameters.

With `--project-wiki`, the server also serves your own project wiki as a
`project` layer. The installer points it at `docs/project-wiki`, relative to
the project root, the wiki the `sw-document-feature` skill writes. The path is
relative so the committed configuration is the same on every machine.

## The tools it exposes

| Tool | Shell equivalent | What it returns |
| --- | --- | --- |
| `list_docs` | `ls` (with `depth`, `glob`) | Folder entries, titles from frontmatter, the folder's `index.md` |
| `grep_docs` | `grep -rin` over `*.md` | Matching lines with context, or `files` and `count` modes |
| `read_doc` | `cat` / `sed -n` | A page or a line range, its frontmatter and a citable `path:from-to` |
| `kb_status` | `cat <layer>/manifest.json` | Which layers and corpus are served, with provenance and counts |

Line numbers match the shell's, so a `grep_docs` hit pages straight into
`read_doc`. There is no ranking and no search engine: discovery comes from the
corpus's own index pages, keywords, hubs and synonyms.

## Installation

Inside the SDK there is nothing to install: the installer registers the server
and your coding agent starts it through `npx` when it needs it. See
[Installation & setup](../reference/installer.md#mcp-servers-and-permission-rules).

`sw-setup` checks it in the **KB MCP** row of its readiness table, with one
`kb_status` call.

### Use it on its own

The server also runs in any stdio MCP client, without the rest of the SDK.
Register it, for example in an `.mcp.json`:

```json
{
  "mcpServers": {
    "ShopwareDevKnowledgeBase": {
      "command": "npx",
      "args": ["-y", "@shopware-ag/sw-dev-knowledge-base-mcp@<version>"]
    }
  }
}
```

Requires Node 20 or later.

{: .note }
On its own, pin an exact version: the corpus is part of the package, so the
version is the content. Inside the SDK the installer does the same: it
registers the exact version this harness release was built with.

| Flag | Environment variable | Effect |
| --- | --- | --- |
| `--wiki-root <dir>` | `WIKI_ROOT` | Serve another wiki root instead of the packaged `wiki/` |
| `--corpus <name>` | `KB_CORPUS` | Select a corpus defined in `kb.config.json` (the package ships only `wiki`) |
| `--project-wiki <dir>` | `KB_PROJECT_WIKI` | Add your project wiki as a `project` layer; `off` disables it |

## Update and uninstall

- **Update:** inside the SDK, update the harness: a new harness release moves
  the pinned version, and `install` writes it into every agent's MCP config.
  See [Update](../setup/update.md). On its own, change the pinned version.
- **Uninstall:** `uninstall` of the SDK removes the server's registration from
  every agent. On its own, remove the entry from your MCP configuration. The
  server leaves no files behind.
