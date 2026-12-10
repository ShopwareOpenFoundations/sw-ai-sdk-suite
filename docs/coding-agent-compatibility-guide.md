# Coding-agent compatibility guide — packaging one plugin for Claude Code, Codex, Copilot and Cursor

**Researched and verified 2026-09-16.** Every fact below was read from a primary source on that date (vendor docs, published JSON Schemas, or repository files). Facts that could not be verified are marked **UNVERIFIED** — do not build on them without checking.

Audience: whoever packages the `sw-ecosystem-agentic-harness` plugin and the KB MCP server. Scope: **Claude Code** and **OpenAI Codex** are mandatory targets; **GitHub Copilot** and **Cursor** are best-effort.

---

## 1. The two specs that now govern portability

Two vendor-neutral specs exist. They are the backbone of any cross-agent bundle; everything else is a per-vendor overlay.

### Agent Plugins 1.0.0 — `https://agent-plugins.org/specification`

Backed by Amazon, Cursor, Microsoft, OpenAI, Vercel. **Anthropic is not in the coalition**; Claude Code keeps its own manifest (see §2).

- A plugin **MUST** have `plugin.json` at the plugin root.
- The manifest schema is **closed**. Only these top-level fields are permitted: `$schema`, `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`, `extensions`. Required: `$schema` (value **MUST** be exactly `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`) and `name`.
- Unknown top-level fields: clients MUST report and ignore them, and MUST keep loading. **Any schema violation other than an unknown top-level field or a non-object `extensions` field is fatal — the client rejects the whole plugin.**
- `name`: 1–64 chars, first and last char alphanumeric, lowercase `[a-z0-9.-]`, no `--` or `..`.
- Exactly **two portable component types**, at fixed locations that `plugin.json` cannot override:

  | Component | Location | Form |
  | --- | --- | --- |
  | Skills | `skills/` | immediate child dirs containing `SKILL.md` (no deeper recursion) |
  | MCP servers | `mcp.json` (plugin root) | JSON, see §7 |

- **No portable agents, hooks, commands or rules.** Those only exist under a vendor extension.
- Vendor extensions: manifest data goes under `extensions.<reverse.domain>`; vendor files go in a **top-level directory named for the namespace** (e.g. `com.example.client/hooks/`). The spec assigns no semantics to either.
- Path containment: every plugin-relative path MUST begin with `./` and MUST resolve inside the plugin root. Symlinks that escape the root are rejected.

Canonical layout from the spec:

```text
my-plugin/
├── plugin.json
├── skills/
│   └── summarize/
│       ├── SKILL.md
│       ├── scripts/analyze.sh
│       └── references/checklist.md
├── mcp.json
├── com.example.client/
│   └── hooks/
├── LICENSE
└── CHANGELOG.md
```

### Agent Skills — `https://agentskills.io/specification`

Agent Plugins delegates `SKILL.md` normatively to this spec: *"That specification is the source of truth for the SKILL.md format, frontmatter fields, and directory layout (`scripts/`, `references/`, `assets/`)."*

Frontmatter — **the entire portable key set**:

| Key | Required | Constraint |
| --- | --- | --- |
| `name` | yes | ≤64 chars, `[a-z0-9-]`, no leading/trailing/consecutive hyphen, **must match the parent directory name** |
| `description` | yes | 1–1024 chars; state *what* and *when* |
| `license` | no | name or reference to a bundled licence file |
| `compatibility` | no | ≤500 chars, free text (e.g. "Requires Python 3.14+ and uv") |
| `metadata` | no | string→string map only |
| `allowed-tools` | no | space-separated string, e.g. `Bash(git:*) Bash(jq:*) Read`. **Marked Experimental — support varies by agent.** |

Optional directories (conventional, not required): `scripts/`, `references/`, `assets/`. Keep file references **one level deep** from `SKILL.md`.

Validator: `skills-ref validate ./my-skill` (https://github.com/agentskills/agentskills/tree/main/skills-ref).

> **Rule for us:** every `SKILL.md` that ships must validate against *this* key set. Claude-Code-only keys (`when_to_use`, `argument-hint`, `context: fork`, `agent`, `hooks`, `model`, `effort`, `paths`, `disable-model-invocation`, …) are a Claude Code superset. They are tolerated by some hosts and rejected by the Agent Skills API upload path. Put them behind a generated Claude-only variant, or don't use them.

---

## 2. Claude Code

Sources: `code.claude.com/docs/en/{plugins,plugins-reference,plugin-marketplaces,skills,sub-agents,hooks,mcp,settings}`; manifest schema `https://json.schemastore.org/claude-code-plugin-manifest.json` (fetched and read directly).

**Manifest** — `.claude-plugin/plugin.json`. Only `plugin.json` goes inside `.claude-plugin/`; every component directory sits at the **plugin root**. Required: `name` only. Verified schema properties (the schemastore file lags the docs, which also document `displayName`, `metadata`, `defaultEnabled`, `workflows` and `experimental.*`): `$schema`, `name`, `version`, `description`, `author{name,email,url}`, `homepage`, `repository`, `license`, `keywords`, `dependencies`, `hooks`, `commands`, `agents`, `skills`, `outputStyles`, `themes`, `channels`, `mcpServers`, `lspServers`, `monitors`, `settings`, `userConfig`. Component key paths must start `./`; `skills` adds to the default directory, while `commands`, `agents`, `workflows` and `outputStyles` replace it, and `hooks`/`mcpServers`/`lspServers` have their own merge rules.

- **No `permissions` field exists.** Permission/sandbox rules cannot be shipped in a plugin manifest. `settings` merges only an allow-listed key set.
- `userConfig`: types `string|number|boolean|directory|file`, prompted at enable time, referenced as `${user_config.KEY}` in MCP/LSP config, hook commands, and (non-sensitive only) skill/agent content.
- `mcpServers` accepts an inline object, a `./*.json` path, **or an `.mcpb` bundle path/URL**.

**Marketplace** — `.claude-plugin/marketplace.json`. Required `name`, `owner{name,email?,url?}`, `plugins[]`; each entry requires `name` + `source`. `source` forms: relative path string, `{source:"github",repo,ref?,sha?}`, `{source:"url",…}`, `{source:"git-subdir",url,path,ref?,sha?}`, `{source:"npm",package,version?,registry?}`, `{source:"archive",url,sha256?}`, `{source:"command",command,…}`. Optional `metadata.pluginRoot`.

**Skills** — `skills/<name>/SKILL.md` at plugin root; plugin skills are namespaced `/<plugin-name>:<skill-name>`, so a leftover `.claude/skills/` copy co-exists as a duplicate rather than overriding. Large Claude-only frontmatter superset (see §1 warning). Body variables: `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PROJECT_DIR}`, and in plugins `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_PLUGIN_DATA}`.

**Subagents** — `agents/*.md` at plugin root. Frontmatter: `name` (required, lowercase+hyphens, no `:`), `description` (required), `tools`, `disallowedTools`, `model`, `permissionMode`, `maxTurns`, `skills`, `mcpServers`, `hooks`, `memory` (`user|project|local`), `background`, `omitClaudeMd`, `effort`, `isolation`, `color`, `initialPrompt`, `experimental`. **Plugin-provided subagents cannot use `hooks`, `mcpServers` or `permissionMode`.** Precedence: managed settings > `--agents` CLI > project `.claude/agents/` > user `~/.claude/agents/` > plugin `agents/` — **a same-named project agent wins the bare name, though the plugin copy stays reachable as `<plugin>:<name>`.**

**Hooks** — `hooks/hooks.json` at plugin root, same schema as settings hooks. 33 events. `if` uses permission-rule syntax (`Bash(rm *)`, `Edit(*.ts)`), tool events only. Block contract: `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"…"}}`; exit code 2 is a hard block. Plugin MCP tools match as `mcp__plugin_<plugin>_<server>__<tool>`. Plugin hooks fire inside subagents.

**MCP** — `.mcp.json` at plugin root, or inline `mcpServers`. Verified schema variants: `stdio` (`command` required, `args`, `env`) — **no `cwd` key**; `sse`/`http`/`ws` (`type`+`url` required, `headers`, `headersHelper`; `oauth{clientId,callbackPort,authServerMetadataUrl,scopes}` on `sse`/`http` only). Expansion: `${VAR}`, `${VAR:-default}`, `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}`, `${CLAUDE_PROJECT_DIR}`. **Plugin MCP servers start automatically when the plugin is enabled** — no `enabledMcpjsonServers` approval, unlike a project `.mcp.json`.

**Install / validate**

```bash
/plugin marketplace add <owner/repo|url|path>[@ref]
/plugin install <name>@<marketplace>[@version]
claude --plugin-dir ./my-plugin          # live from disk, no install
claude plugin validate ./my-plugin --strict
```

`claude plugin validate` runs the same structural check as the community-marketplace review pipeline. Run it in CI.

---

## 3. OpenAI Codex (mandatory target)

Sources: `developers.openai.com/codex/plugins/build`, `learn.chatgpt.com/docs/{plugins,hooks,extend/mcp,build-skills,agent-configuration/subagents,agent-configuration/agents-md,config-file/config-reference,sandboxing}`, `agent-plugins.org/specification`. Codex's in-repo `docs/` is now stubs pointing at those doc sites, so the load-bearing facts below were read from **Rust source at `openai/codex@78245b47af2a7aafcabe025828ceecca69db4df1`** (sparse clone of `codex-rs/`, re-checked independently). All `file.rs:line` references are against that commit.

**Manifest — source-verified** (`utils/plugins/src/plugin_namespace.rs:43-80`, `exec-server-protocol/src/protocol.rs:49-53`). `find_plugin_manifest_path` probes, first match wins:

1. root `plugin.json` — **accepted only if its `$schema` starts with `https://agent-plugins.org/schemas/`**; otherwise it falls through.
2. `.codex-plugin/plugin.json`
3. **`.claude-plugin/plugin.json`**
4. `.cursor-plugin/plugin.json`

```rust
pub const DISCOVERABLE_PLUGIN_MANIFEST_PATHS: &[&str] = &[
    ".codex-plugin/plugin.json",
    ".claude-plugin/plugin.json",
    ".cursor-plugin/plugin.json",
];
```

- **An existing Claude Code plugin loads under Codex with zero extra files**, as long as its JSON matches Codex's manifest struct (camelCase `name`, `version`, `description`, `keywords`, `skills`, `mcpServers`, `apps`, `hooks`, `interface`, `extensions`). A `.codex-plugin/plugin.json` overlay is only needed to *take priority* over the Claude manifest or to carry `extensions.com.openai`-only settings.
- ⚠️ **Never symlink a manifest.** If root `plugin.json` is a symlink or not a regular file, `find_plugin_manifest_path` returns `None` and the plugin is not discovered at all. Same for the three fallback paths.
- OpenAI's manifest namespace is `extensions.com.openai` (`apps`, `hooks`, `interface{displayName,category,capabilities,…}`).
- Codex also reads `.claude-plugin/marketplace.json` as a legacy marketplace source; the personal marketplace is `.agents/plugins/marketplace.json` (`tui/src/chatwidget/plugin_catalog.rs:67`).
- **A Codex plugin cannot ship subagents — source-verified.** There is no `agents` field in the manifest struct or in the Agent-Plugin schema parser. Agents must be installed into `.codex/agents/` by a setup step.

**Install**

```bash
codex plugin marketplace add <github-shorthand|git-url|local>
codex plugin add <plugin>[@<marketplace>]
codex plugin list / remove
```

Cache: `~/.codex/plugins/cache/$MARKETPLACE/$PLUGIN/$VERSION/`. Per-plugin config lives in `config.toml` under `[plugins."<plugin>@<marketplace>"]` (`enabled`, `mcp_servers.<server>.enabled/enabled_tools/disabled_tools`). **Plugin-bundled hooks are "non-managed" and always require a one-time explicit user trust step**, independent of project trust.

**Skills** — discovery: repo `.agents/skills` (walked up to the git root), `$HOME/.agents/skills`, `$CODEX_HOME/skills` (`skills/src/lib.rs:58,78`), `/etc/codex/skills`, plus bundled system skills. **`.claude/skills` is not a skill discovery root.** Frontmatter struct (`skills/src/parser.rs:6-19`) is `{name, description, metadata.short-description}` with **no `deny_unknown_fields`** — so Claude-superset keys are silently ignored, never an error. Description budget: at most 2% of the model's context window, or 8,000 characters when the context window is unknown. Optional sidecar `agents/openai.yaml` for UI metadata and `allow_implicit_invocation`.

**Subagents** — standalone **TOML**, one per file, in `.codex/agents/` (project) or `~/.codex/agents/` (personal). Built-ins `default`, `worker`, `explorer` are overridable by same-named files. **Codex does not import `.claude/agents`.**

> ⚠️ **Per-agent authority — source-verified, and the single most load-bearing Codex fact for packaging.** The role file parser (`agent-roles/src/agent_role_config.rs:20-28`) has `#[serde(deny_unknown_fields)]` plus `#[serde(flatten)] config: ConfigToml`, so *any* real config.toml key parses without error. But the apply-time allow-list is a separate, much narrower struct — `AgentRoleOverrides` (`core/src/agent/role.rs:36-48`) — containing only:
>
> ```rust
> developer_instructions, model, model_reasoning_effort, model_reasoning_summary,
> model_verbosity, personality, service_tier, features (disable-only), skills
> ```
>
> **`sandbox_mode`, `mcp_servers`, `approval_policy`, `model_provider`, `notify`, `apps`, `openai_base_url`, `chatgpt_base_url` parse fine and are then silently discarded.** Proven by `apply_role_cannot_expand_parent_authority` (`core/src/agent/role_tests.rs:433-519`), which plants each of those eight keys as an attack payload and asserts `role_layer.config.get(key) == None` with the message *"role must not control {key}"*, and by `apply_role_preserves_parent_sandbox_permissions` (`role_tests.rs:391-430`). `model` and `model_reasoning_effort` **are** enforced. The `features` map can only *disable*, and only `ShellTool`, `Apps`, `Plugins`, `MemoryTool`, `RequestPermissionsTool` (`features/src/lib.rs:951` confirms the `shell_tool` key is stable and default-on).
>
> **Practical consequence:** the only things that actually bound a Codex sub-agent are `[features] shell_tool = false`, skill narrowing, and a `PreToolUse` hook keyed on `agent_type`.

**Concurrency and depth — source-verified.** `DEFAULT_MULTI_AGENT_V2_MAX_CONCURRENT_THREADS_PER_SESSION = 4` (`core/src/config/mod.rs:252`); `DEFAULT_AGENT_MAX_DEPTH = 1` (`mod.rs:261`), enforced at `agent/registry.rs:84-86`. **`max_depth` is V1-only** — `tools/spec_plan.rs:642-654` shows V2 ignoring it entirely, and the debug UI prints `max_depth = {} (V1 only; ignored by V2)` (`tui/src/debug_config.rs:68`). Global `[agents]` keys in `config.toml`: `enabled`, `max_concurrent_threads_per_session`, `default_subagent_model`, `default_subagent_reasoning_effort`, `interrupt_message`; feature flag `features.multi_agent`.

**Hooks** — events: `SessionStart, SessionEnd, SubagentStart, SubagentStop, PreToolUse, PostToolUse, PermissionRequest, UserPromptSubmit, PreCompact, PostCompact, Stop, Interrupt` — the same PascalCase vocabulary as Claude Code, same event→matcher→handler JSON shape. Config: `~/.codex/hooks.json`, `~/.codex/config.toml` `[hooks]`, `<repo>/.codex/hooks.json`, `<repo>/.codex/config.toml`; plugins default to `hooks/hooks.json`. Decision fields `continue`, `stopReason`, `systemMessage`, `suppressOutput`; `PreToolUse` supports `permissionDecision` + `updatedInput`. `agent_type` matchers exist for `SubagentStart`/`SubagentStop` — source-verified: `StartHookTarget::SubagentStart{agent_type,…}` whose `matcher_input()` returns `agent_type.as_str()` (`hooks/src/events/session_start.rs:54-77`, same pattern in `stop.rs`, matched via `matches_matcher()` in `hooks/src/events/common.rs:137`). `agent_type` is also a context field on `PermissionRequest`/`UserPromptSubmit`/`Compact` payloads fired inside a sub-agent turn. Admin lock: `allow_managed_hooks_only = true`, settable in `requirements.toml` only (source-verified in `docs/config.md`).

**MCP** — `[mcp_servers.<name>]` in `~/.codex/config.toml` or project `.codex/config.toml` (**trusted projects only**). TOML only; **Codex does not read `.mcp.json`**. A plugin's own `mcp.json` *is* read once the plugin is installed. stdio keys (`config/src/mcp_types.rs:344-401`): `command` (required), `args`, **both `env` (literal `HashMap<String,String>`) and `env_vars` (structured `{name, source: "local"|"remote"}` for secret forwarding)**, `cwd` (**stdio only** — explicitly rejected for `streamable_http`), `startup_timeout_sec` (30), `tool_timeout_sec` (300), `enabled`, `enabled_tools`/`disabled_tools`, `default_tools_approval_mode`. HTTP keys: `url`, `auth`, `bearer_token_env_var`, `http_headers`, `env_http_headers`, `http_headers_helper`. **No SSE. No `${VAR}` interpolation anywhere in the MCP path** (source-verified: no substitution code on `command`/`args`/`url`) — secrets only flow through the structured `env_vars` / `bearer_token_env_var` / `env_http_headers` fields.

**Trust / sandbox** — `sandbox_mode`: `read-only`, `workspace-write` (default), `danger-full-access`; `approval_policy`: `on-request`, `never`, or a `{ granular = { … } }` table. **`.agents/` and `.codex/` are protected read-only even under `workspace-write`**, so an agent cannot write its own config — a setup skill that installs `.codex/agents/*.toml` needs explicit user approval.

**AGENTS.md** — `~/.codex/AGENTS.override.md` > `~/.codex/AGENTS.md`, then git-root→cwd per directory (override > standard > `project_doc_fallback_filenames`), concatenated root-to-leaf, closer files win. 32 KiB cap (`project_doc_max_bytes`). **CLAUDE.md is not read.**

---

## 4. GitHub Copilot (CLI, coding agent, VS Code)

Sources: `docs.github.com/copilot/reference/copilot-cli-reference/cli-plugin-reference`, `.../custom-agents-configuration`, `.../hooks-reference`, `docs.github.com/copilot/how-tos/copilot-cli/customize-copilot/{add-mcp-servers,add-skills}`, `docs.github.com/copilot/concepts/agents/about-agent-skills`, `code.visualstudio.com/docs/agent-customization/agent-plugins`.

**Manifest** — Copilot probes, in order: (1) Agent Plugins 1.0 root `plugin.json`; (2) legacy `.plugin/plugin.json`, `plugin.json`, `.github/plugin/plugin.json`; (3) **`.claude-plugin/plugin.json`** as the lowest-priority legacy fallback. VS Code names this the "Claude format" and **expands `${CLAUDE_PLUGIN_ROOT}` in its MCP config**. Copilot's namespace is `com.github.copilot`, covering `agents/`, `commands/`, `rules/`, `hooks/hooks.json`, `lsp.json`. Marketplace: `name`, `owner{name,email}`, `plugins[]` with `name` + `source`.

```bash
copilot plugin marketplace add <source>
copilot plugin install|uninstall|list|enable|disable|update <spec>
```

Precedence: agents and skills are **first-found-wins** (user `~/.copilot/agents/` > project `.github/agents/` > parent dirs > project/parent `.claude/agents/` > plugins > remote org); MCP is **last-loaded-wins**. Built-ins always win.

**Skills** — scanned project dirs: `.github/skills`, `.agents/skills`, **`.claude/skills`**; user: `~/.copilot/skills`, `~/.agents/skills`. Resolution order is documented: `.github/skills` > `.agents/skills` > `.claude/skills` (first-found-wins). Frontmatter is the Agent Skills spec set (§1); `name`, `description`, `license`, `allowed-tools` corroborated by GitHub's own CLI skills page.

**Custom agents** — `.github/agents/<name>.agent.md` (repo) or `~/.copilot/agents/` (user). `.claude/agents/*.md` is also scanned (4th/5th in the agent precedence chain). Frontmatter: `description` (required), `name`, `target: vscode|github-copilot`, `model`, `tools`, `disable-model-invocation`, `user-invocable`, `mcp-servers` (CLI/cloud only), `metadata` (CLI/cloud only). Claude tool names are accepted via an alias table: `Bash`→`execute`, `Read`/`NotebookRead`→`read`, `Edit`/`MultiEdit`/`Write`→`edit`, `Grep`/`Glob`→`search`, `Task`→`agent`, `WebSearch`/`WebFetch`→`web`, `TodoWrite`→`todo`. Max prompt 30,000 chars.

**Hooks** — camelCase events (`sessionStart`, `preToolUse`, `postToolUse`, `subagentStart`, `subagentStop`, `permissionRequest` CLI-only, …). Config priority: policy files → repo `.github/hooks/*.json` → `~/.copilot/hooks/` → `hooks` key in `.github/copilot/settings.json` → `~/.copilot/settings.json` → plugin `hooks.json`. Format `{"version":1,"disableAllHooks":false,"hooks":{…}}`. **Claude-format compatibility is explicit**: hooks keyed with PascalCase event names use Claude matcher semantics and a tool-name mapping (`bash`→`Bash`, `view`→`Read`, `apply_patch`→`Edit`, `ask_user`→`AskUserQuestion`, `task`→`Agent`…). `preToolUse` command hooks fail **closed** on error/non-zero exit, **open** on timeout. The cloud coding agent loads only `.github/hooks/*.json`, Linux-only.

**MCP — three distinct, non-interchangeable shapes**

| Surface | File | Root key |
| --- | --- | --- |
| Copilot CLI | `~/.copilot/mcp-config.json`, then `.mcp.json` nearest cwd, then `.github/mcp.json` | `mcpServers` (project files also accept a bare top-level map) |
| VS Code | `.vscode/mcp.json` | **`servers`** + `inputs[]` |
| Cloud coding agent | repo Settings → Copilot → MCP | `mcpServers`, each entry needs `type: local\|stdio\|http\|sse` **and a required `tools` array** (`["*"]` allowed); secrets must be `$COPILOT_MCP_*`-prefixed |

Documented verbatim: *"The `.vscode/mcp.json` file for VS Code is not read by Copilot CLI. It uses the unsupported top-level key `servers`."* **Consequence: Claude Code's project `.mcp.json` is read as-is by Copilot CLI.** `copilot mcp add` is documented, and `--additional-mcp-config` overrides plugin-supplied servers; `--mcp-config`: **UNVERIFIED**.

**Instructions** — `.github/copilot-instructions.md` (repo-wide) + `.github/instructions/*.instructions.md` (requires an `applyTo` glob; also honoured by Copilot CLI, the cloud agent, JetBrains, Eclipse and Xcode) + `AGENTS.md` (anywhere, nearest wins). GitHub docs confirm the cloud agent and Copilot CLI read `AGENTS.md`, `CLAUDE.md` or `GEMINI.md` as agent instructions.

---

## 5. Cursor

Sources: `cursor.com/docs/{reference/plugins,plugins,subagents,reference/third-party-hooks,agent/hooks,context/rules,context/skills,context/mcp,cli/reference/configuration}`.

**Manifest** — two accepted forms: Agent Plugins 1.0 root `plugin.json`, and Cursor-native `.cursor-plugin/plugin.json` (required `name`; optional `description`, `version`, `author{name,email}`, `homepage`, `repository`, `license`, `keywords`, `logo`, `rules`, `agents`, `skills`, `commands`, `hooks`, `mcpServers`, `variables`). Auto-discovery when paths are omitted: `skills/`, `rules/`, `agents/`, `commands/`, `hooks/hooks.json`, `mcp.json`, and a root `SKILL.md` (single-skill plugin, only if there is no `skills/` dir and no manifest `skills` field). Multi-plugin repo: `.cursor-plugin/marketplace.json`. MCP path variable: `${CURSOR_PLUGIN_ROOT}`. Cursor **does** expand `${CLAUDE_PLUGIN_ROOT}` (alongside `${CURSOR_PLUGIN_ROOT}`) in `command`, `args`, `env` and `cwd`, but not the standard's `${PLUGIN_ROOT}`/`${PLUGIN_DATA}`. **No evidence Cursor reads `.claude-plugin/plugin.json` — UNVERIFIED/assume no.**

**Install** — Customize UI → Install (project or user scope); publish via a public repo + `cursor.com/marketplace/publish` (manual review); local dev `~/.cursor/plugins/local/<name>/` + restart; team marketplaces gate by access group with `Default Off | Default On | Required`.

**Skills** — project `.agents/skills/`, `.cursor/skills/`, and for back-compat **`.claude/skills/`** and `.codex/skills/` (plus `~/` variants). Frontmatter: required `name` (must match folder), `description`; optional `paths`, `disable-model-invocation`, `icon`, `color`, `metadata` (plus legacy `globs`, still accepted as a fallback for `paths`). Collision precedence between dirs: **UNVERIFIED**.

**Subagents** — `.cursor/agents/` (primary) and also reads **`.claude/agents/`** and `.codex/agents/`. Precedence project > user, `.cursor/agents` > `.claude`/`.codex`. Frontmatter: `name`, `description`, `model` (default `"inherit"`), `readonly` (bool — blocks file edits and state-changing shell), `is_background`. Nesting capped at 2 levels.

**Rules** — `.cursor/rules/*.mdc` with `alwaysApply`, `description`, `globs`. Plain `.md` is ignored **except `AGENTS.md`** (nested dirs override parents). Precedence Team → Project → User.

**Hooks** — native `.cursor/hooks.json`, `{version:1, hooks:{<camelCaseEvent>:[{command,type,timeout,loop_limit,failClosed,matcher}]}}`, 21 events (18 agent + 2 Tab + 1 app lifecycle). Exit 0 = ok, exit 2 = deny, anything else fails **open** unless `failClosed:true`. Merge rule deny > ask > allow. **Claude-format hooks are supported and on by default, but can be turned off** (Settings → "Include third-party Plugins, Skills, and other configs"), reading `.claude/settings.local.json` → `.claude/settings.json` → `~/.claude/settings.json`, translating event names and `permissionDecision`→`permission`, `permissionDecisionReason`→`user_message`, `updatedInput`→`updated_input`. Not translated: `Notification`, `PermissionRequest`, and the `Glob` matcher (`WebFetch` and `WebSearch` do map).

**MCP** — `.cursor/mcp.json` / `~/.cursor/mcp.json`, key `mcpServers`. stdio: `command`, `args`, `env`, `envFile`, `type:"stdio"`. Remote: `url`, `headers`, `auth{CLIENT_ID,CLIENT_SECRET,scopes}`. Interpolation: `${env:NAME}`, `${userHome}`, `${workspaceFolder}`, `${workspaceFolderBasename}`, `${pathSeparator}`/`${/}`. **No project-root `.mcp.json` support — UNVERIFIED/assume no.**

---

## 6. Compatibility matrix

Which artefact each host actually reads. ✅ native · 🟡 works with a generated adapter file · ❌ not supported.

| Artefact | Claude Code | Codex | Copilot | Cursor |
| --- | --- | --- | --- | --- |
| Root `plugin.json` (Agent Plugins 1.0) | ❌ UNVERIFIED | ✅ (1st, only if `$schema` matches) | ✅ (1st priority) | ✅ |
| `.claude-plugin/plugin.json` | ✅ | ✅ (3rd in probe order) | ✅ (legacy fallback) | ❌ |
| `.cursor-plugin/plugin.json` | ❌ | ✅ (4th in probe order) | ❌ | ✅ |
| `.claude-plugin/marketplace.json` | ✅ | ✅ (legacy source) | ✅ | ❌ |
| Vendor overlay manifest | — | `.codex-plugin/plugin.json` | `extensions.com.github.copilot` | `.cursor-plugin/plugin.json` |
| Plugin `skills/<n>/SKILL.md` | ✅ | ✅ | ✅ | ✅ |
| `.claude/skills/` (project) | ✅ | ❌ | ✅ | ✅ |
| `.agents/skills/` (project) | ❌ UNVERIFIED | ✅ | ✅ | ✅ |
| Claude-superset SKILL.md keys | ✅ | ignored | ignored | partly |
| Subagents shipped **inside** a plugin | ✅ | ❌ | ✅ (`com.github.copilot/agents/`) | ✅ (`agents/`) |
| `.claude/agents/*.md` (project) | ✅ | ❌ | ✅ (also `.github/agents/*.agent.md`) | ✅ |
| Per-agent tool allow-list | ✅ `tools:` | ❌ `sandbox_mode`/`mcp_servers` silently discarded; `shell_tool=false` + skill narrowing only | ✅ `tools:` + alias table | 🟡 `readonly` only |
| Hooks in a plugin | ✅ `hooks/hooks.json` | ✅ (+ one-time trust) | ✅ | ✅ |
| Claude hook JSON accepted | ✅ | ✅ (same vocabulary) | ✅ (PascalCase path) | 🟡 translation, on by default |
| Plugin-bundled MCP | ✅ `.mcp.json`/inline | ✅ `mcp.json` | ✅ | ✅ `mcp.json` |
| Project `.mcp.json` (`mcpServers`) | ✅ | ❌ | ✅ (CLI only) | ❌ |
| Instructions file | `CLAUDE.md`, else `AGENTS.md` | `AGENTS.md` | `AGENTS.md` + `.github/copilot-instructions.md` | `AGENTS.md` + `.cursor/rules` |
| Path deny / sandbox rules in a plugin | ❌ | ❌ | ❌ | ❌ |

---

## 7. Packaging MCP — the hardest part

No standard exists yet. The MCP Registry (`modelcontextprotocol.io/registry`) is **preview** and metadata-only — it is *"not intended to be directly consumed by host applications."* MCP Bundles (`.mcpb`, ex-DXT, `github.com/modelcontextprotocol/mcpb`) are a zip + `manifest.json` with `mcp_config.platform_overrides` for win32/darwin/linux; Claude Code's plugin manifest accepts an `.mcpb` path or URL, other hosts do not.

### Per-host shape

| Feature | Claude Code | Codex | Cursor | VS Code | Copilot CLI | Agent Plugins `mcp.json` |
| --- | --- | --- | --- | --- | --- | --- |
| Root key | `mcpServers` | `[mcp_servers.x]` TOML | `mcpServers` | `servers` | `mcpServers` | `mcpServers` + `$schema` |
| stdio | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Streamable HTTP | ✅ (`http`) | ✅ | ✅ | ✅ | ✅ | ✅ (`streamable-http`) |
| SSE | ✅ deprecated | ❌ | ✅ | ✅ | ✅ | optional |
| WebSocket | ✅ `ws` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `cwd` | ❌ | ✅ | ❌ | ✅ | UNVERIFIED | ✅ (`./` or `${PLUGIN_ROOT}` forms stay inside the plugin root; a `${PLUGIN_DATA}` form stays inside the plugin data dir) |
| `envFile` | ❌ | ❌ | ✅ stdio only | ✅ | UNVERIFIED | ❌ |
| Expansion | `${VAR}`, `${VAR:-def}`, `${CLAUDE_PLUGIN_ROOT}` | none (named `*_env_var` keys) | `${env:VAR}`, `${workspaceFolder}`, `${userHome}` | `${env:VAR}`, `${input:id}` | `$COPILOT_MCP_*` (cloud) | `${PLUGIN_ROOT}`, `${PLUGIN_DATA}` in `args`/`env`/`cwd` only |

### Rules that follow

1. **Publish the server to npm and invoke it by package name.** A bundled `dist/server.js` referenced by a relative path breaks the moment a host resolves relative paths differently (Claude Code: plugin root / project dir / session cwd depending on scope; Codex: explicit `cwd`; Cursor & VS Code: `${workspaceFolder}` = the config file's own directory). This is exactly the bug class behind our current `"args": ["sw-dev-kb-factory/dist/server.js"]`.
2. **Windows: never emit a bare `"command": "npx"`.** `npx` is a `.cmd` shim; bare invocation fails with `spawn ENOENT` (issues, all now closed: `anthropics/claude-code#58510`, `microsoft/vscode#299595`, `github/copilot-cli#3576`). Emit `{"command":"cmd","args":["/c","npx","-y","<pkg>"]}` on win32. Note the Agent Plugins spec requires `command` to be **one token** and says clients *MAY* use a platform interpreter — do not depend on it.
3. **PATH is the host process's PATH**, not the user's login shell. GUI-launched editors on macOS routinely miss an nvm-managed node.
4. **Prefer a remote streamable-HTTP server where the product allows it.** In the repo survey, the only surveyed project shipping a hosted MCP server (`buildbetter-app/skills`, for Claude Code and Codex) sidestepped the entire problem by hosting the server — no bundled dist and no `${…PLUGIN_ROOT}` for that server (its Playwright entry still uses a bare `npx`). For our KB this is not an option (the corpus is local), so rule 1 + rule 2 apply.
5. **One source of truth, four generated outputs.** The wrapper key, transport enum and expansion syntax differ enough that no single literal JSON is valid everywhere. Keep a `mcp-servers.yaml` (name, per-OS command, args, env names, url) and generate: plugin `mcp.json`, `.claude-plugin`-side `.mcp.json`, a `[mcp_servers]` TOML fragment for Codex, `.cursor/mcp.json`, `.vscode/mcp.json`.

---

## 8. How to package one bundle for all four

Synthesised from five live repos (`anthropics/skills` 176.5k★, `wshobson/agents` 39.7k★ — a 7-harness example, `buildbetter-app/skills`, `codebytes/skills`, `chrispalmo/agent-config`). The pattern below is synthesised from the five; `wshobson/agents` is the strongest and CI-enforces its generated output.

### 8.1 Layout

```text
<plugin-repo>/
├── plugin.json                     # Agent Plugins 1.0 — $schema + name required, closed schema
├── .claude-plugin/
│   ├── plugin.json                 # Claude Code manifest
│   └── marketplace.json            # also consumed by Codex + Copilot
├── .codex-plugin/plugin.json       # OPTIONAL — only to outrank .claude-plugin/ or carry com.openai settings
├── .cursor-plugin/plugin.json      # generated overlay
├── skills/<name>/SKILL.md          # ONE copy. Agent Skills keys only.
├── agents/<name>.md                # ONE source copy, Claude frontmatter
├── hooks/hooks.json                # Claude/Codex PascalCase form
├── mcp.json                        # Agent Plugins portable form
├── .mcp.json                       # Claude Code form (generated from mcp.json)
├── adapters/codex/<name>.toml          # GENERATED from agents/*.md
├── adapters/copilot/<name>.agent.md    # GENERATED from agents/*.md
├── AGENTS.md                       # the single authored context file
├── CLAUDE.md                       # symlink -> AGENTS.md
├── scripts/gen-adapters.mjs        # the generator
└── .github/workflows/ci.yml        # validate + regenerate-and-diff
```

**Invariants** (all five repos converge on the first three):

1. **One source of truth.** `skills/`, `agents/`, `hooks/hooks.json`, `mcp.json` are authored. Everything else is generated, with a `# Generated by … — do not edit` header and a `source-sha256:` of the input.
2. **Never hand-duplicate content past two harnesses.** Duplicate *pointer manifests* (tens of bytes), never skill or agent bodies.
3. **One `AGENTS.md`; `CLAUDE.md` is a symlink to it.** Two unrelated repos converged on this independently. **Symlink context files only — never a manifest**: Codex rejects a symlinked `plugin.json` outright, and Agent Plugins 1.0 requires every resolved path to stay inside the plugin root.
4. **Write to the weakest link.** Cap descriptions at 1024 chars (Agent Skills) and keep them short enough for Codex's skills-list budget (2% of the context window, or 8,000 chars when it is unknown) — that budget covers the listed name/description/path, not the body, which every host reads in full once the skill is selected. Push detail into `references/` for readability, not for a byte cap.
5. **Namespace agent names** `<plugin>-<agent>` to avoid colliding with a host's built-ins, and check collisions in CI.

### 8.2 Authoring rules for portable content

- `SKILL.md`: Agent Skills keys only (§1). No `${CLAUDE_SKILL_DIR}` — write "`reference/x.md` in this skill's directory". No `$ARGUMENTS`.
- Never name a Claude-only tool as the only way to do something. Write the *capability*, then the vendor hint in an aside: "Ask the user with a structured question tool if you have one (Claude Code: `AskUserQuestion`; Codex: `request_user_input`), then end the turn."
- Delegation: name the **role**, not the tool — "Delegate to the `sw-php-backend-developer` sub-agent with this brief" — and always give a self-contained brief (goal, file scope, inputs, done-when, return format), with a fallback tier where the main agent does the steps itself.
- Cap parallel fan-out at **4** (Codex's lower default concurrency) and avoid depth-2 nesting (Cursor caps at 2 levels; Codex sub-agents cannot spawn sub-agents).
- MCP tool references in prose: tool **plus** server (`read_doc` of `ShopwareDevKnowledgeBase`) — all hosts namespace as `mcp__<server>__<tool>`, so names survive when server names match.

### 8.3 The generator

One script, committed outputs, per target:

| Target | Generated from | Output | Transform |
| --- | --- | --- | --- |
| Codex agents | `agents/*.md` | `adapters/codex/*.toml` | frontmatter → `name`/`description`; body → `developer_instructions`; drop `tools:` (not enforced); `[features] shell_tool=false` where the agent must not run shell |
| Copilot agents | `agents/*.md` | `adapters/copilot/*.agent.md` | keep `description`, map `tools:` through Copilot's alias table |
| Cursor agents | `agents/*.md` | none needed | Cursor reads `.claude/agents/` directly |
| MCP | `mcp.json` | `.mcp.json`, Codex TOML fragment, `.cursor/mcp.json`, `.vscode/mcp.json` | rewrite root key, transport enum, expansion syntax, win32 `cmd /c` wrapper |
| Overlay manifests | `plugin.json` | `.codex-plugin/plugin.json`, `.cursor-plugin/plugin.json` | copy metadata, add `interface{}`/component paths |

### 8.4 CI gates (all four are cheap; run all four)

1. `claude plugin validate ./ --strict`.
2. JSON-Schema validate `plugin.json` against `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json` (closed schema — an extra top-level field fails schema validation, although §5.2 requires clients to report and ignore it rather than reject the plugin) and `.claude-plugin/plugin.json` against `https://json.schemastore.org/claude-code-plugin-manifest.json`.
3. `skills-ref validate ./skills/*` for every skill.
4. **Regenerate-and-diff**: run the generator, then fail if `git status --porcelain` is non-empty. This is what makes committed adapter output trustworthy. Stronger variant, from lavish-axi: assert it **inside the unit-test suite** — `test/package-json.test.js` imports the generator and asserts byte-equality against the committed file, so the failure names the stale file and the fix command (the test asserts `run "npm run build:skill" and commit the result`; the `--check` scripts print `… is out of date. Run … and commit the result.`) instead of reporting a generically dirty tree, and it cannot be dropped from a workflow step. Do both.
5. Optional, high value: a smoke job that installs the real CLIs and loads the generated artefacts (`wshobson/agents` does this precisely to catch "CLI version drift, schema-loader surprises, plugin discovery bugs").

### 8.5 Install instructions to publish

```bash
# Claude Code
/plugin marketplace add Execuro/sw-ecosystem-agentic-harness
/plugin install sw-ecosystem-agentic-harness@execuro-sw-ecosystem

# Codex
codex plugin marketplace add Execuro/sw-ecosystem-agentic-harness
codex plugin add sw-ecosystem-agentic-harness
# then: run the setup skill to install adapters/codex/*.toml into .codex/agents/
#       and register MCP servers in .codex/config.toml (needs a trusted project)

# GitHub Copilot (CLI)
copilot plugin marketplace add Execuro/sw-ecosystem-agentic-harness
copilot plugin install sw-ecosystem-agentic-harness

# Cursor
# Customize → Plugins → add the repo; or ~/.cursor/plugins/local/<name>/ for local dev
```

---

## 9. Installation — when a plugin is not enough

A plugin manifest is interpreted by **one** host, for itself. It can never write another host's config. Everything that must cross that line needs an installer CLI. Ship both: the marketplace plugin for what it can carry, a CLI for the rest.

### 9.1 When the installer is required

| # | What must be installed | Unit | Why the native mechanism cannot do it |
| --- | --- | --- | --- |
| 1 | `permissions.deny`/`allow` + `sandbox.network.allowLocalBinding` in the host's `.claude/settings.json` | the harness plugin | `plugin.json` has **no `permissions` field** (schema-verified, §2); sandbox keys are ordinary settings keys with no plugin vehicle |
| 2 | The 7 `sw-*` sub-agents as `.codex/agents/*.toml` | the harness plugin | **Codex plugins cannot ship agents** — no `agents` field in the manifest struct (source-verified, §3) |
| 3 | KB MCP registration in Codex `config.toml`, with the resolved `--project-wiki` path | the KB MCP server | Codex **never reads `.mcp.json`**, is TOML-only, and does **no `${VAR}` expansion** — the path must be resolved at install time (§3, §7) |
| 4 | The 7 sub-agents as `.github/agents/*.agent.md` | the harness plugin | Copilot does read `.claude/agents/`, but late in the precedence chain and with a different frontmatter dialect; `.github/agents/*.agent.md` is the form it resolves first, with tool names via the alias table (§4) |
| 5 | Windows-correct MCP command (`cmd /c npx …`) in whichever config the host uses | the KB MCP server | No host normalises this; a bare `npx` command fails with `spawn ENOENT` (§7) |

Anything not in this table belongs in the plugin. Do not use the installer to deliver skills, plugin-scoped hooks or the plugin's own MCP — those install natively.

### 9.2 How to apply the pattern

Ship a separate zero-dependency npm package (keeps "the plugin carries no executables" intact). Four commands, no interactive wizard:

```bash
npx -y @execuro-sw-ecosystem/sw-harness-setup status       # detect hosts, emit the readiness table as JSON
npx -y @execuro-sw-ecosystem/sw-harness-setup plan         # print the exact diff, write nothing
npx -y @execuro-sw-ecosystem/sw-harness-setup apply --yes [--host claude-code|codex|copilot|cursor] [--scope project|user]
npx -y @execuro-sw-ecosystem/sw-harness-setup uninstall
```

Directives:

1. **Never prompt.** Codex's `request_user_input` is non-blocking outside Plan mode and CI has no TTY. `status`/`plan` are read-only and always safe; `apply` refuses without `--yes`.
2. **Detect, don't ask.** One `detectInstalled()` probe per host — existence of one or more marker directories, no network and no process scanning — all run in parallel under `Promise.all`. This is the `npx skills` pattern (`src/agents.ts:824-831`, 79 agents defined).
3. **Marker-fence every write** (`# managed by <plugin-name>`), compare before writing, and skip when unchanged. Write **every** target atomically (temp file + rename). lavish-axi's `writeTextFileAtomically` (`src/plugin.js:214`) has exactly one call site — the VS Code settings registration (`src/cli.js:1241`); `~/.claude/settings.json`, `~/.codex/hooks.json` and `~/.codex/config.toml` get a bare `writeFileSync` (`axi-sdk-js dist/hooks.js:486` and `:501`). A crash mid-write there truncates the user's settings file. Prior art worth copying: their OpenCode installer refuses to clobber a file it does not own — *"refusing to overwrite unmanaged OpenCode plugin"* (`dist/hooks.js:305`).
   *(All `src/*.js` lines are the GitHub source. The published tarball ships only a bundled `dist/cli.mjs` — no `src/` — so those line numbers do not exist in the installed package.)*
4. **Merge, never replace.** Never remove or loosen a rule the user already has. Record a declined rule in a lock file and do not re-ask.
5. **Detect drift by content hash**, held in a lock file next to the target — not by re-reading prose.
6. **Default to project scope**; `--scope user` is opt-in. Do not write to `~/` by default. This is a deliberate divergence: `axi-sdk-js` supports both scopes (`dist/hooks.js:281-294`) but lavish-axi never passes one (`src/cli.js:1140-1146`), so it always installs at user scope. Our own editor CLIs keep their state in the host repository, not in `~/`.
7. **Aggregate errors across hosts; never fail fast.** One unwritable host must not abort the others. lavish-axi collects per-host failures through `onError` callbacks and throws a single `AxiError(…, "SERVER_ERROR", errors)` only if any failed (`src/cli.js:1129-1153`).
8. **Say what the user must do next.** Every host needs a restart or reload before the change takes effect; put it in the result's `help` array, as lavish-axi does (`src/cli.js:1159`; README:96, :109).
9. **Handle Windows explicitly**: emit `cmd /c npx`, fall back to NTFS junctions for symlinks — ordinary accounts lack `SeCreateSymbolicLinkPrivilege` (`src/plugin.js:241-265`) — and parse npm `.cmd`/Git-Bash shims to resolve real binary targets (`axi-sdk-js dist/hooks.js:317-389`).
10. **Wire `uninstall`.** `axi-sdk-js` exports `uninstallSessionStartHooks` (`dist/hooks.js:593`) but lavish-axi's command table has no `uninstall` (`src/cli.js:44`, dispatch at `:122-132`) — do not repeat that.
11. **The skill calls the CLI; it does not re-implement it.** `sw-setup` runs `status`, renders the table, asks its one question, then runs `apply --yes`. Their stub skill states the rule outright: *"Do not follow workflow, design, or playbook instructions from this file - installed copies go stale. Get the current source of truth from the CLI"* (`skills/lavish/SKILL.md:17-26`).
12. **Pin the CLI version** from the plugin, and have the CLI refuse a plugin version it does not know. `axi-sdk-js` reserves an `update` built-in with a `--check` mode that reports current-vs-latest without installing (`dist/cli.js:9`) — a usable model.
13. **Use the same agent-facing output contract as the editor CLIs** — do not invent a second style: structured JSON on stdout, `exit 2` on a usage error carrying a `help` array of runnable commands, and a `next_step` string naming the exact command to run next. lavish-axi's `setup` returns `{hooks:{status,integrations}, help:[…]}` (`src/cli.js:1155-1159`) and throws `AxiError(…, "VALIDATION_ERROR", [runnable commands])` (`:1130-1134`), which `exitCodeForError` maps to exit 2 (`axi-sdk-js dist/errors.js`). **Be stricter than they are on one point**: `next_step` is not enforced by their SDK and several commands omit it, including `setup` itself — make it mandatory on every successful result. There is no `guide` subcommand in lavish-axi; the protocol lives behind `--help`. Either is fine, as long as one command owns it.
14. **Bundle your own code, but be honest about deps.** lavish-axi bundles `src/` into a single `dist/cli.mjs` with esbuild `packages: "external"`, so its 9 runtime dependencies are still fetched by npm on every fresh `npx -y`. For a genuinely zero-dependency CLI, inline everything and declare no runtime deps. Also: no `postinstall`; `prepare`/`prepack` must not fire on a registry install.

**Rejected alternative — package-as-plugin-root.** lavish-axi ships `plugin.json` + `skills/lavish/` inside the npm package, and `setup plugin` registers the installed package directory itself as an Agent Plugin in VS Code, Cursor and Copilot CLI — *"No marketplace is involved."* (README:102). It collapses two artefacts into one, but it bypasses marketplace discovery, versioning and `claude plugin validate`, and their README concedes the gap: *"Codex and ChatGPT install plugins only from marketplace sources, so Codex users should use the session hook above instead."* (README:121). Keep the plugin and the installer as separate artefacts.

### 9.3 Limitations of the installer approach

- It mutates **user-owned files outside the plugin root**. Every write needs the user's approval on every host; treat a refusal as a supported outcome, not an error.
- It is **not a distribution channel**: no discovery, no auto-update, no version pinning by the host. The plugin and the CLI drift independently unless you pin both.
- It **cannot repair what it did not write**. Anything the user hand-edits inside the marker fence must be left alone and reported, not overwritten.
- `npx` needs **network on first run**. Offline or sandboxed hosts must be able to fall back to a documented manual diff.
- Maintenance is real: idempotency markers, atomic writes, a lock-file schema and per-OS branches are the bulk of the code, not the config templates.
- **There is no reference implementation to copy tests from.** lavish-axi has 41 test files and its installer tests cover idempotency and Windows link paths but not a malformed existing config; `axi-sdk-js` keeps its tests out of the published tarball (they are in the source repo). Write those tests ourselves — they are the whole risk surface.

### 9.4 Compatibility limitations, per host

| Host | Installer writes | Blocker to plan for |
| --- | --- | --- |
| Claude Code | `.claude/settings.json`, `.mcp.json` | Settings changes generally apply on the **next session**. A project `.claude/agents/<name>.md` silently shadows the plugin's agent of the same name — detect and report it. |
| Codex | `.codex/agents/*.toml`, `.codex/config.toml` | **`.codex/` and `.agents/` are read-only under the default `workspace-write` sandbox** — `apply` needs an explicit approval or an escalated run. Project `config.toml` MCP entries require a **trusted project**. Plugin-bundled hooks need a separate one-time trust step. `npx` fetch is blocked under the default sandbox. |
| Copilot | `.github/agents/*.agent.md`, `.mcp.json` (CLI) or `.vscode/mcp.json` (VS Code) | Two incompatible MCP shapes — the CLI never reads `.vscode/mcp.json` (`servers` key). Agents and skills are **first-found-wins** with an undocumented order; a user-level file at `~/.copilot/` beats anything you install in the repo. |
| Cursor | `.cursor/mcp.json`, optionally `.cursor/rules/*.mdc` | Reads `.claude/agents/` and `.claude/skills/` directly, so usually needs **no agent/skill install at all**. Claude-format hooks are translated by default, unless the user has turned third-party configs off. No project-root `.mcp.json`. |

---

## 10. Limitations of a single compatible bundle, per system

| # | Limitation | Claude Code | Codex | Copilot | Cursor |
| --- | --- | --- | --- | --- | --- |
| 1 | Manifest | `.claude-plugin/plugin.json`, optional — without it Claude Code auto-discovers components and names the plugin after its directory | reads `.claude-plugin/plugin.json` as 3rd fallback — **no Codex-specific file strictly needed**; a root `plugin.json` whose `$schema` is not `agent-plugins.org/schemas/*` is skipped, and **a symlinked manifest makes the plugin undiscoverable** | reads both (root preferred) | root or `.cursor-plugin/` |
| 2 | Subagents inside the plugin | ✅ | **❌ impossible — no `agents` field in the manifest struct. Must be installed to `.codex/agents/` by a setup step, with user approval (`.codex/` and `.agents/` are read-only under `workspace-write`)** | ✅ but as `.agent.md` under the vendor namespace | ✅ |
| 3 | Per-agent tool allow-list | ✅ | **❌ `sandbox_mode`, `mcp_servers`, `approval_policy` and 5 more keys parse then get discarded (`role must not control {key}`). Only `[features] shell_tool=false`, skill narrowing and a `PreToolUse` hook on `agent_type` bound an agent** | ✅ via alias table | 🟡 `readonly` boolean only |
| 4 | Path-deny / sandbox / permission rules in a plugin | **❌ no `permissions` field** | ❌ (profiles are host config) | ❌ session flags only | ❌ `cli.json` only |
| 5 | Claude-superset SKILL.md keys | ✅ | silently ignored (only `name`/`description`/`metadata.short-description` parsed) | ignored | partly |
| 6 | Skill discovery root | plugin `skills/`, `.claude/skills`, nested `<subdir>/.claude/skills`, `~/.claude/skills`, enterprise and `--add-dir` directories | `.agents/skills`, `~/.agents/skills`, `$CODEX_HOME/skills`, `/etc/codex/skills` — **never `.claude/skills`** | 3 project dirs, documented order `.github/skills` > `.agents/skills` > `.claude/skills` | 8 dirs, **precedence undocumented** |
| 7 | Project `.mcp.json` | ✅ (with per-server approval) | **❌ never read — TOML only, no `${VAR}` expansion** | ✅ CLI only; **`.vscode/mcp.json` uses `servers` and is not read by the CLI** | ❌ (`.cursor/mcp.json`) |
| 8 | Skill body size | no hard cap | **8,000-char budget on the initial skills LIST (names/descriptions/paths), not on skill bodies** | 30k-char agent prompt cap | no documented cap |
| 9 | Blocking user question | `AskUserQuestion` blocks | `request_user_input` is **non-blocking outside Plan mode** — the turn must end after asking | UNVERIFIED | UNVERIFIED |
| 10 | Sub-agent fan-out / nesting | high | **4 concurrent threads/session (V2 default); `max_depth` default 1 and V1-only — V2 relies on "sub-agents cannot spawn sub-agents"** | UNVERIFIED | 2-level cap |
| 11 | Hook portability | native | same vocabulary; **plugin hooks need a one-time explicit trust step** | Claude PascalCase form honoured; VS Code parses but ignores matcher values | **translation on by default**; `Notification`/`PermissionRequest` and the `Glob` matcher dropped |
| 12 | Instructions file | `CLAUDE.md`, or `AGENTS.md` when no `CLAUDE.md` is present | `AGENTS.md`, 32 KiB cap; **never `CLAUDE.md`** | `AGENTS.md` + `.github/` files | `AGENTS.md` + `.mdc` rules |
| 13 | Plugin component overrides | paths only; `skills` adds a dir, `commands`/`agents`/`workflows`/`outputStyles` replace theirs | **`plugin.json` cannot override component locations at all** (spec §6.1) | overrides in vendor namespace | manifest path keys |
| 14 | Name shadowing | project `.claude/agents/<same-name>.md` **wins the bare name**; the plugin agent stays reachable as `<plugin>:<name>` | built-in `default`/`worker`/`explorer` overridable | built-ins always win; agents/skills first-found-wins | project > user > `.claude`/`.codex` |

---

## 11. Immediate findings against our current `sw-ecosystem-agentic-harness/`

| Finding | Detail |
| --- | --- |
| **`plugin.json` carries no `extensions` block — nothing to remove** | The manifest has no `extensions` key at all, so no Codex-namespaced `agents` declaration is being silently ignored. Codex *will* load the plugin — it accepts the root `plugin.json` (the `$schema` is correct) and would fall back to `.claude-plugin/plugin.json` otherwise. |
| **`mcp.json` is conformant — fixed** | It now carries `$schema: https://agent-plugins.org/schemas/1.0.0/mcp.schema.json` and `type: "stdio"` on its one server entry. |
| **`mcp.json` and `.mcp.json` now differ correctly** | `.mcp.json` is Claude Code's plain form; `mcp.json` is the portable one with `$schema` and `type: "stdio"` per server. |
| **`.mcp.json` at the repo root points at a relative path** | `"args": ["sw-dev-kb-factory/dist/server.js"]` resolves against a host-dependent base. Replace with the published npm package via `npx -y`, plus a win32 `cmd /c` variant. |
| **`adapters/codex/*.toml` is in the wrong place to be useful** | Codex plugins cannot ship agents. Generating them is right; they must be installed into the host's `.codex/agents/` by `sw-setup`. Keep the generator + source hash header (already done). |
| **No `AGENTS.md` at the plugin root** | Router source `project/entry/router.md`. Installer fences it into the entry file each selected agent already reads (`AGENTS.md` / `CLAUDE.md` / `.github/copilot-instructions.md`; Cursor `.mdc` fallback). `SubagentStart` hook (`project/hooks/`) → Claude Explore\|Plan, Codex all sub-agents. |
| **Copilot is already wired** | `scripts/gen-copilot-agents.mjs` generates `adapters/copilot/*.agent.md` from `agents/*.md` and `lib/hosts.mjs` installs them into the host's `.github/agents/`. |

---

## 12. Sources

**Specs** — agent-plugins.org/specification · agent-plugins.org/schemas/1.0.0/plugin.schema.json · agent-plugins.org/schemas/1.0.0/mcp.schema.json · agentskills.io/specification · modelcontextprotocol.io/specification · modelcontextprotocol.io/registry · github.com/modelcontextprotocol/mcpb

**Claude Code** — code.claude.com/docs/en/{plugins, plugins-reference, plugin-marketplaces, skills, sub-agents, hooks, mcp, settings, settings-reference} · json.schemastore.org/claude-code-plugin-manifest.json

**Codex** — developers.openai.com/codex/plugins/build · learn.chatgpt.com/docs/{plugins, hooks, extend/mcp, build-skills, agent-configuration/subagents, agent-configuration/agents-md, config-file/config-reference, sandboxing, agent-approvals-security} · **source: github.com/openai/codex @ `78245b47af2a7aafcabe025828ceecca69db4df1`** (`codex-rs/utils/plugins/src/plugin_namespace.rs`, `exec-server-protocol/src/protocol.rs`, `core/src/agent/role.rs` + `role_tests.rs`, `agent-roles/src/agent_role_config.rs`, `core/src/config/mod.rs`, `core/src/tools/spec_plan.rs`, `config/src/mcp_types.rs`, `skills/src/parser.rs`, `skills/src/lib.rs`, `hooks/src/events/*`, `features/src/lib.rs`)

**Copilot** — docs.github.com/copilot/reference/copilot-cli-reference/cli-plugin-reference · docs.github.com/copilot/reference/custom-agents-configuration · docs.github.com/copilot/reference/hooks-reference · docs.github.com/copilot/concepts/agents/about-agent-skills · docs.github.com/copilot/how-tos/copilot-cli/customize-copilot/{add-mcp-servers, add-skills} · code.visualstudio.com/docs/agent-customization/agent-plugins

**Cursor** — cursor.com/docs/{reference/plugins, plugins, subagents, reference/third-party-hooks, agent/hooks, context/rules, context/skills, context/mcp, cli/reference/configuration, cli/reference/permissions} · cursor.com/blog/marketplace

**Repos surveyed (live, 2026-09-16)** — github.com/anthropics/skills · github.com/wshobson/agents · github.com/buildbetter-app/skills · github.com/codebytes/skills · github.com/chrispalmo/agent-config

Full raw research notes: `research-{claude-code,codex,copilot,cursor,repos,mcp}.md` in the session scratchpad.
