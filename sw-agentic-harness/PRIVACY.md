# Privacy

The Shopware Ecosystem Agentic Harness is published by shopware AG.

- **Collected by shopware AG:** nothing. The plugin, the installer and the editors have no telemetry and no account, and send no data to shopware AG.
- **Local files:** they read and write files in your project (skills, agents, settings, MCP configuration, the lock, `specs/`, `var/.sw-agentic-harness/`). Nothing leaves your machine through them.
- **Network:** the npm registry, to fetch the exact-pinned packages `@shopware-ag/sw-agentic-harness`, `@shopware-ag/sw-dev-knowledge-base-mcp` and `@playwright/mcp`, and one `npm view` version check in `sw-setup`. The Specs Editor page loads Excalidraw from `esm.sh` in your browser when you open a diagram. npm and `esm.sh` see the requests under their own policies.
- **MCP servers** run locally, as child processes of your coding agent.
- **Your prompts and code** go to the provider of your coding agent (Claude Code, Codex, Copilot, Cursor) under that provider's policy, not this package's.

Questions: [GitHub Issues](https://github.com/ShopwareOpenFoundations/sw-ai-sdk-suite/issues). Security reports: [SECURITY.md](SECURITY.md).
