---
title: Components
nav_order: 4
has_children: true
description: The four components of the Shopware AI SDK and the two npm packages that ship them.
---

# Components
{: .no_toc }

The Shopware AI SDK has four components, shipped as two npm packages. You
install it once, through the Agentic Harness; these pages describe what each
component does.
{: .fs-6 .fw-300 }

| Component | npm package | How you get it |
| --- | --- | --- |
| [Agentic Harness](agentic-harness.md) | `@shopware-ag/sw-agentic-harness` | you install it, it is the entry point; for Claude Code also the plugin `sw` |
| [Dev Knowledgebase](knowledge-base.md) | `@shopware-ag/sw-dev-knowledge-base-mcp` | registered by the installer, fetched by your coding agent |
| [Specs Editor](specs-editor.md) | inside `@shopware-ag/sw-agentic-harness` | installed with the harness |
| [Tender Discovery Tool](tender-discovery-tool.md) | inside `@shopware-ag/sw-agentic-harness` | installed with the harness |

Installing, updating and removing them is covered once for the whole SDK:
[Installation & setup](../setup/installation.md), [Update](../setup/update.md) and
[Uninstallation](../setup/uninstallation.md).

All four are developed in one repository, the
[SDK suite](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite):
`sw-agentic-harness/` (with the two editors inside) and `sw-dev-kb-factory/`.
