---
title: Tender Discovery Tool
parent: Components
nav_order: 4
description: A local page to turn a client tender into confirmed Shopware scope, and export the answers to the client's workbook.
---

# Tender Discovery Tool
{: .no_toc }

Work through a client tender on one live page: confirm scope, answer the
client's questions and export the response workbook. Ships inside the Agentic
Harness.
{: .fs-6 .fw-300 }

- npm: inside `@shopware-ag/sw-agentic-harness`, no package of its own
- Source: [`sw-agentic-harness/sw-tender-discovery-tool/`](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/tree/master/sw-agentic-harness/sw-tender-discovery-tool)

<details open markdown="block">
  <summary>On this page</summary>
  {: .text-delta }
1. TOC
{:toc}
</details>

## What it is

The `sw-discover-tender` skill turns a client's RFI, RFP, RFQ or project plan
into confirmed Shopware scope, in one working document:
`specs/rfp-NNNN-slug-analysis.md`. The Tender Discovery Tool renders that
document as a page on `127.0.0.1` and applies what you do there.

- An agent extracts every requirement into three fixed tabs: **Functional**,
  **Non-functional** and **Project & services**, plus a Project information
  table.
- Each scope item gets a Requirement Coverage (OOTB, Configuration, Extension,
  ISV or Custom), a confidence, an effort figure, assumptions for you to accept,
  and a Client Response.
- You confirm items, answer questions and edit responses in place. Larger
  changes go to the agent as one batch.
- The document is **Ready** when every scope item is confirmed.

It covers scope and effort only: never costs, prices, licence fees or budgets.
It does not design the solution: that is `sw-design-solution`.

## Installation

Nothing to install on its own. The tool's code ships in the harness package,
and the installer writes its skill, `sw-tender-discovery-tool`, into each
coding agent with the other skills. Every call the skills make runs the same
harness version that installed them.

The tool is a command group of the harness CLI:

```bash
npx -y @shopware-ag/sw-agentic-harness@latest sw-tender-discovery-tool guide
```

`guide` lists every subcommand with its arguments. You rarely run them
yourself: `sw-discover-tender` drives the tool.

{: .note }
Requires Node **20.15** or later: it uses `zlib.crc32` to write the response
workbook.

## Use it

Start `sw-discover-tender` with `--editor` and the client's source document:

```text
/sw-discover-tender specs/rfp-0001-acme.xlsx --editor
```

The tool accepts an `.xlsx` or `.csv` workbook or a PDF. It reads the source,
an agent sorts the requirements into the tabs, intake confirms itself and the
analysis starts automatically, in chunks.

| Tab | What it shows |
| --- | --- |
| Overview | Totals, confidence, the export gate, open questions and anything not taken over from the source |
| Project information | 18 fixed rows, editable in place |
| Functional, Non-functional, Project & services | The scope items, one row each: tick to confirm, edit Client Response and Internal note in place |
| Integrations, Glossary, Log | The integrations found, the glossary terms and the log of every run and export |

Notes, chat and decisions on proposed assumptions collect in the **Queued**
block of the Agent panel and go to the agent as one batch.

### Export the response

Ask for it from the page, or from your coding agent:

```text
/sw-discover-tender specs/rfp-0001-acme-analysis.md --export
```

- For an `.xlsx` source, the answers are written into a **copy** of the client's
  own workbook. Styles and dropdowns stay exactly the client's.
- For a CSV or PDF source, the tool builds its own workbook with one tab per
  scope tab.
- Every export writes a new `<base>-response-v<n>.xlsx` and never overwrites an
  existing file. The page can filter the items changed since the last export.

## Where things are written

| Path | What it holds |
| --- | --- |
| `specs/rfp-NNNN-slug-analysis.md` | The working document. Yours, committed with the project |
| `var/.sw-agentic-harness/sw-tender-discovery-tool/<slug>/` | Per-tender side files: the page session, the normalised source and the exported `<base>-response-v<n>.xlsx` workbooks. Ignored by git |
| `var/.sw-agentic-harness/sw-tender-discovery-tool/partner-profile.md` | Your partner profile, shared by every tender of this project |

The analysis document and the client's source file stay where you put them: the
tool never moves your files. It binds only to `127.0.0.1`. The root rule is the
same as the Specs Editor's: the tool runs in the folder that holds
`.agents/sw-agentic-harness.lock`, or the one `--root` names.

## Update and uninstall

- **Update:** the tool moves with the harness. Re-running the installer's
  `install` at `@latest` writes the new version into its skill. See
  [Update](../setup/update.md).
- **Uninstall:** `uninstall` of the harness removes the tool's skill and
  `var/.sw-agentic-harness/sw-tender-discovery-tool/`, partner profile and
  exported workbooks included. Your analysis documents stay; copy any workbook
  you want to keep out of `var/` first. See
  [Uninstallation](../setup/uninstallation.md).
