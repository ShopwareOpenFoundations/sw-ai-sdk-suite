# Healing the wiring

`scripts/rewire.mjs check` compares `reference/wiring.json` with what the unit folders at the repository root contain right now and prints one line per difference, prefixed by its kind. This table says what each kind means and what to edit. `discover --json` prints the observed facts the fix is taken from — copy values from there, never from memory.

| Kind | Meaning | Fix | Where |
| --- | --- | --- | --- |
| `unit-missing` | The wiring names a unit folder that is not at the repository root | Stop. Tell the user to restore the folder from git (`git status`); only remove the entry when the unit was retired on purpose | — |
| `unit-unknown` | A repository-root folder `sw-*` with a `package.json` named `@shopware-ag/…` has no wiring entry | Add an entry: `path`, `package` and `cli` from `discover`; `install` per the CLI's usage (`harness-apply` for an installer that lists `apply`, none otherwise); `placeholder` only for a unit whose installer fills one in; `mcp` only for an MCP server the harness registers | `wiring.json` |
| `package-renamed` | `package.json` `name` changed | Set `package` to the observed name; the npx override pattern follows from it | `wiring.json` |
| `cli-moved` | The `bin` entry no longer matches `cli` | Set `cli` to the observed bin path (relative to the unit) | `wiring.json` |
| `mcp-server-changed` | The harness's `project/config/mcp-servers.json` registers the KB under another name, flag or default | Set `mcp.name` and `mcp.args` to the observed values | `wiring.json` |
| `install-command-gone` | The unit's CLI usage no longer lists the verb in `install.args[0]` | Read the CLI's usage; if the verb was renamed, change `install.args`; if the install mechanism changed shape (new output format, new flags), extend the `harness-apply` branch in `apply()` and add the case to `rewire.test.mjs` | `wiring.json`, else `scripts/` |
| `override-unmapped` | A shipped or installed file invokes `npx -y @shopware-ag/<pkg>` and no unit provides `<pkg>` | If a unit folder provides it, add that unit (see `unit-unknown`); if it is a package this repository does not hold, report it — the call stays on npm | `wiring.json` or report |
| `dangling-reference` | A root file listed in `rootReferences` mentions a `<unit folder>/<path>` that does not exist | Fix the mention in the named file (an `ah-*` skill, `ah-*` agent, `README.md` or `AGENTS.md`) | the named file |
| `fixtures-missing` | The folder named by `fixtures.from` is not at the repository root | Stop. Tell the user to restore it from git (`git status`); only change `fixtures.from` when the fixtures moved on purpose | `wiring.json` or report |
| `kb-dist-stale` | A file under the KB's `src/` is newer than `dist/server.js` | Report with the build hint; never build from this skill (the bundle is built by that unit) | report |

After every edit: `node --test .claude/skills/ah-rewire/scripts/rewire.test.mjs` must stay green, then re-run `check` until it exits 0. A change to `scripts/rewire.mjs` ships with its test. A difference that fits no row is new: add the kind to `check()`, a row here, and a test — do not paper over it in the wiring.

## What `apply` removes

The installed tree must equal what the current units ship, plus the overrides, and nothing else — the installer never prunes a file it stopped shipping, so this skill does. Two classes, same rule for each: **ours goes, unknown origin waits for `--force`**.

| Artifact | Ours when | Handling |
| --- | --- | --- |
| A file under `overrideScope` that no unit's `targets` or `skills` accounts for | its path is in the harness lock's `files`, or its content carries an override string | `pruned` (deleted, emptied directories removed up to the target dir, lock entry dropped); otherwise `stray` → exit 1, deleted only with `--force` |
| A server in the target's `.mcp.json` other than `mcp.name` whose command or args point into the KB unit folder or at the KB package | always — only this skill or the installer writes such a pointer | removed; its lock `json_pointers` entry dropped |

Never candidates: `var/.sw-agentic-harness/**` (tool state), `.claude/agent-memory/**`, `.claude/settings*.json`, anything outside `overrideScope`.

## What the wiring fields mean

- `path` — unit folder, relative to the repository root.
- `package` — npm name; every `npx -y <package>@<version>` in an installed copy is rewritten to `node <path>/<cli>`, the path being relative to the target or absolute (`--paths`). The editors are command groups of the harness CLI, so `npx -y <harness package>@<version> sw-specs-editor <command>` becomes `node <path>/bin/cli.mjs sw-specs-editor <command>`, the version replaced by the tree.
- `placeholder` — harness only: the token its source files carry where the installer writes `<package>@<version>` (`{{HARNESS_PACKAGE}}`). `apply` compares installed copies with the source after the installer's substitution, and rewrites the same token straight to the tree path.
- `cli` — the file to run instead of the npm package. The KB's is its server bundle.
- `install.kind` — `harness-apply` (installer with a JSON result body, run with `--root <target> --json`; `install.args` carries one `--agent` per host). `install.args` is the fixed part of the command.
- `targets` — harness only: `{from, to}` pairs, a shipped directory of the unit and where the installer puts it in the target, one per host layout (skills for three hosts, agents, Codex and Copilot adapters; the editor skills ride in `skills`); used to tell our own copies from hand edits and to find what no unit ships any more.
- `lock` — harness only: the installer's lock file inside the target; a copy whose hash matches it is the installer's to update.
- `mcp` — KB only: the server `name`, the flag plus target-relative default that follow the bundle path, and `files`: every host config that registers it. Form `claude` writes the machine-independent `sh -c` entry (`$CLAUDE_PROJECT_DIR`, bundle path per `--paths`, project-relative wiki); `absolute` (Cursor, VS Code/Copilot JSON) and `toml` (Codex `config.toml`) write an absolute bundle path, because those hosts' server cwd is not under this skill's control, and the same project-relative wiki path. A host file the installer did not create is skipped.
- `overrideScope` — the installed files the npx rewrite runs over. `overrideNote` — the blockquote inserted under the first heading of every rewritten `SKILL.md`. `rootReferences` — the repository-root files whose `<unit folder>/…` mentions must resolve.
