// The install protocol, in one place.
//
// The `sw-setup` skill is a stub that sends the agent here rather than
// restating any of this: an installed copy of a skill goes stale, this does
// not, because it ships with the CLI that implements it.

import * as out from './out.mjs';
import { PKG_NAME, PKG_VERSION } from './content.mjs';

const RUN = `npx -y ${PKG_NAME}@${PKG_VERSION}`;

export const GUIDE = `# ${PKG_NAME} — install protocol

This CLI installs the Shopware agentic harness — 11 \`sw-*\` skills and 8
\`sw-*\` sub-agents — into whichever coding agents this repository uses, and
registers the MCP servers and permission rules they depend on.

## The loop

1. \`${RUN} install\`
   The whole install in one command. It never prompts for consent — typing
   the verb is the consent — but it does still need to know **which** coding
   agent(s) to write into, resolved in order: \`--agent\`, if given; else the
   target agents in the lock (step 2); else the agents the lock already
   records as installed, if this is a re-run; else, with a real
   terminal attached, an interactive picker (Enter takes the detected
   agents); else it exits 2 with the four
   \`${RUN} install --agent <a>\` commands as \`help\` rather than guess or
   hang — Codex's question tool does not block outside Plan mode, and CI has
   no terminal, so a skill invoking this must always pass \`--agent\`.
   The install writes one lock, \`.agents/sw-agentic-harness.lock\`, with the
   mode of each agent (\`installer\` or \`plugin\`). Commit it with the installed files: it is never
   gitignored, holds no per-machine value, and carries the target agents, so a
   fresh clone installs for the same agents without asking. The KB MCP entry's
   \`--project-wiki\` is \`docs/project-wiki\` unless \`--project-wiki <path>\`
   says otherwise.

2. \`${RUN} agents [--agent <a> ...]\`
   Reads, or with \`--agent\` sets, the coding agents this project targets, in
   the lock (\`.agents/sw-agentic-harness.lock\`, committed, so every developer
   shares them). Marker directories only produce \`candidates\`; an explicit
   first \`--agent\` choice on \`install\` is saved too. Once set, \`status\`
   judges only those agents and \`install\` needs no \`--agent\`.

3. \`${RUN} status\`
   Read-only, optional. Reports the target agents, what is already
   installed, and anything that has drifted since it was installed. Always safe.

4. \`${RUN} plan\`
   Prints the exact set of changes and writes nothing. Every entry says what it
   would do and why. Show this to the user before applying.

5. \`${RUN} apply --yes\`
   The scriptable name for the same write \`install\` performs — use it for
   re-runs and repairs. It refuses without \`--yes\`, and resolves which
   agent(s) to touch the same way \`install\` does (see step 1).

6. \`${RUN} uninstall --yes\`
   Needs the lock; without one it removes nothing. Removes, for every agent at
   once and even if you edited them: the \`sw-*\` folders the install created
   (whole, whatever you added inside), the files and config entries it wrote
   into shared folders (one the install created goes once empty; top-level
   \`.claude\`, \`.codex\`, \`.cursor\`, \`.github\`,
   \`.vscode\` never; \`.agents\` only when the install created it and it is
   empty), the tool state and temp files (\`var/.sw-agentic-harness/\`), and, on a
   run without errors, the lock. After an
   error the lock keeps only what failed, so a re-run resumes. Kept, listed as
   \`kept\`: nothing at or under a symlink (a \`sw-*\` folder holding one stays
   whole), a file that was there before install (the lock's \`foreign\`), and a
   config file that is no longer valid JSON or now uses JSONC. It never touches
   \`specs/\` documents, \`docs/project-wiki/\`, \`tests/acceptance/\`, plugin code
   and test scaffolds, \`.gitignore\` lines, your own entry-file and config
   content, or anything else under \`var/\`; \`left_in_place\` lists what exists of
   them (empty under \`--scope user\`, which only removes an older per-user install).

## Flags

  --agent claude-code|codex|copilot|cursor  select one coding agent,
                                             repeatable — see the resolution
                                             order in step 1 above; a skill
                                             invoking \`install\`/\`apply\` must
                                             always pass it, since it has no
                                             terminal
  --config-only                             Claude Code plugin project step
                                             (with --agent claude-code only)
  --switch                                  allow a Claude Code mode change
  --scope project|user                      status and uninstall only;
                                             install, apply and plan are
                                             per project
  --root <path>                             default: the current directory
  --json                                    print the result object instead of
                                             the human summary — a skill or
                                             agent always passes this
  --verbose                                 include the per-file detail

## Entry files and research sub-agent hooks

\`plan\`/\`status\` \`--json\` report:

- \`detected[]\`: agents found in the project, each with its \`evidence\`.
- \`entry_files[]\`: \`{target, change, reaches[], reason, body}\`. \`body\` is
  the router text written into the file, inside a managed block.
- \`hooks[]\`: \`{file, event, matcher, command, trust_note}\`. Each is a
  SubagentStart hook that injects the same router into research sub-agents.
- \`codex_trust\`: \`{trusted}\` when Codex is a target (project scope), else \`null\`.
- \`warnings[]\`.

Show \`entry_files[]\`, the router and every hook \`command\` to the user
before \`apply\`. The entry file is the one each agent already reads; a
CLAUDE.md is never created in an AGENTS.md project.

## The two visual editors

The Specs Editor and the Tender Discovery Tool ship in this package. \`install\`
and \`apply\` write their skills (\`sw-specs-editor\`, \`sw-tender-discovery-tool\`)
into every agent with the rest, and write this package's own name and version
into every editor call of the skills they install. The skills run
\`npx -y <this package>@<version> sw-specs-editor <command>\` and
\`npx -y <this package>@<version> sw-tender-discovery-tool <command>\`; each
editor's \`guide\` is its session protocol. A project moves to newer editors by
re-running the installer. \`uninstall\` deletes the skills.

## What you can rely on

- **\`--json\` puts exactly one JSON object on stdout.** Every successful
  result carries a \`next_step\` string: the literal command to run next.
  Errors carry a \`help\` array of runnable commands. Without \`--json\`,
  \`install\`, \`status\`, \`plan\` and \`uninstall\` print a short human
  summary of that same object instead — same body, one view for a person and
  one for a program. Anything parsing this output must pass \`--json\`.
- **Exit codes:** 0 success, 2 usage error (your invocation was wrong,
  including \`install\`/\`apply\` run with no \`--agent\`, no existing lock and
  no terminal to ask on), 1 the work could not be done.
- **Nothing is silently overwritten.** A file we did not install, or one you
  edited after we installed it, is reported as \`conflict\` or \`drift\` and
  left exactly as it is. Its \`remedy\` field tells the user what to do.
- **Existing rules are never removed or loosened.** Permission lists are
  merged. A rule you delete after install is recorded as declined and is never
  offered again.
- **Re-running is free.** A second \`apply\` reports everything as
  \`unchanged\` and does not rewrite a single byte.

## The one thing it cannot preserve

Rewriting a JSON config re-serialises it, so an array the user had written on
one line comes back expanded one element per line. Indentation, line endings,
a BOM and key order are all preserved; inline array style is not, because
preserving it would mean shipping a JSON parser that keeps a full syntax tree,
and this CLI has no dependencies by design. Nothing is lost — the value is
identical — but the diff is larger than the change. A file with comments or
trailing commas is never rewritten at all; it becomes a manual step instead.

## After applying

Every coding agent reads its configuration at startup. The result's \`help\`
array names the restart or reload each one needs — pass it on to the user
rather than assuming the change is already live.

## Keeping it current

This guide is version ${PKG_VERSION}. To install or upgrade to the newest
published version, run \`npx -y ${PKG_NAME}@latest install\`. Omitting
\`@latest\` can reuse a copy already in the \`npx\` cache or this project's
\`node_modules\`, so you would silently stay on whatever version you first
installed.

## If you are a skill

Call this CLI. Do not re-implement any of it, and do not copy this text into a
skill file — run \`${RUN} guide\` and follow what it says now.
`;

export async function main() {
  return out.ok('guide', {
    version: PKG_VERSION,
    next_step: `${RUN} install`,
    help: [`${RUN} install`, `${RUN} status --json`, `${RUN} plan --json`, `${RUN} apply --yes --json`],
    guide: GUIDE,
  });
}
