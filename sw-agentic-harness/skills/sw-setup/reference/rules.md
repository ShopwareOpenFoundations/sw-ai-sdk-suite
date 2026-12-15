# Rules

- Everything stays under the project directory; never a global install,
  never a path under `~`.
- Host tools that cannot live under the project (Node, shopware-cli, Docker
  itself) are reported with install advice only, never installed.
- Credentials (ATS env values) are prompted for as part of the single
  question in step 3, never invented, never printed back once entered.
- A fix that runs inside a container says so in the step list; if the
  container is not running at execution time it stops and reports that —
  sw-setup never starts the developer's stack itself.
- The Project wiki fix invokes `sw-document-feature --setup` with the Skill
  tool; the KB MCP row only reports whether the platform layer is built —
  the corpus ships already built inside the
  `@shopware-ag/sw-dev-knowledge-base-mcp` package. If `platform` is
  not `implemented`, the fix is to check the registration (re-run the
  installer CLI's `apply --yes --json`) or update that package — never build a
  corpus here. Neither is replicated in this skill.
- This skill never writes a coding agent's configuration file itself
  (`.mcp.json`, permission grants, `.gitignore` lines). Every such write goes
  through the installer CLI's `apply --yes --json`, after the user's yes.
