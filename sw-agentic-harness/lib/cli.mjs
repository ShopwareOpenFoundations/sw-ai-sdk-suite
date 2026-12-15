#!/usr/bin/env node
// sw-agentic-harness — the single entry point.
//
// Every lib module exports its command as a function taking argv and never
// looks at process.argv, so the dispatch works identically whether the package
// is reached directly, through npm's .bin symlink, or through `npx`.

import * as out from './out.mjs';

// A consumer that stops reading (`| head`, a truncating harness) closes our
// stdout, and the next write raises EPIPE. That is the reader's choice, not an
// error of ours, so exit quietly instead of dumping a stack over the output.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (e) => {
    if (e?.code === 'EPIPE') process.exit(out.EXIT_OK);
    throw e;
  });
}

const COMMANDS = {
  status: async () => (await import('./commands.mjs')).status,
  plan: async () => (await import('./commands.mjs')).plan,
  apply: async () => (await import('./commands.mjs')).apply,
  install: async () => (await import('./commands.mjs')).install,
  uninstall: async () => (await import('./commands.mjs')).uninstall,
  agents: async () => (await import('./commands.mjs')).agentsCommand,
  guide: async () => (await import('./guide.mjs')).main,
};

// The two editors ship inside this package. Each keeps its own command table
// behind its prefix: `<prefix> <command>` runs that editor's own bin/cli.mjs
// with the prefix removed from argv.
const EDITORS = {
  'sw-specs-editor': '../sw-specs-editor/bin/cli.mjs',
  'sw-tender-discovery-tool': '../sw-tender-discovery-tool/bin/cli.mjs',
};

const USAGE = `usage: sw-agentic-harness <command> [options]
       sw-agentic-harness sw-specs-editor <command> [options]
       sw-agentic-harness sw-tender-discovery-tool <command> [options]

  install    [--agent <a>] [--config-only] [--switch] [--root <path>]
  status     [--agent <a>] [--scope project|user] [--root <path>]
  plan       [--agent <a>] [--root <path>]
  apply      --yes [--agent <a>] [--config-only] [--switch] [--root <path>]
  uninstall  --yes [--scope project|user] [--root <path>]
  agents     [--agent <a> ...] [--scope project|user] [--root <path>]
             show, or with --agent anchor, the project's target agents
  guide      print the install protocol

  install is apply --yes under a friendlier name: the whole install in one
  command, no --yes needed — typing the verb is the consent for that write;
  it can still ask which coding agent(s), see below.

  <a> is one of: claude-code, codex, copilot, cursor. Repeat --agent to select
  several. install/apply resolve which agent(s) to use, in order: --agent if
  given; else the anchored target agents (\`agents --agent <a>\`, stored next
  to the lock file); else the agents already recorded in the lock file, if
  one exists; else, with a terminal attached, an interactive picker; else
  exit 2 with the four "... install --agent <a>" commands as help. An
  explicit choice is anchored on the first install. status reports only the
  anchored agents when there are any; uninstall always covers every agent
  and prunes them from the anchored targets.

  --config-only is the Claude Code plugin project step: lock, MCP servers,
  rules and router entry, no skills, sub-agents or hook. It takes exactly
  --agent claude-code. --switch allows a Claude Code mode change: with
  --config-only, installer to plugin; with apply alone, plugin back to
  installer. Without --switch each agent keeps its recorded mode.

  --scope user stays on status and uninstall only; install, apply and plan
  write per project. For a per-user Claude Code install use the plugin.
  --root defaults to the current directory.

  sw-specs-editor and sw-tender-discovery-tool are the two visual editors
  that ship in this package; each takes its own commands, listed by
  \`sw-agentic-harness <editor> --help\` and by its \`guide\`.
  install writes both editor skills with the rest. uninstall deletes them,
  with the tool state and temp files; run it with a lock present (see guide,
  step 6).

  --json      print the result object instead of the human summary
  --verbose   include the per-file detail --json carries

install, status, plan and uninstall print a short human summary on stdout.
Add --json for the machine-readable object, which always carries a next_step.
Run \`sw-agentic-harness guide\` first — it is the install protocol.`;

const argv = process.argv.slice(2);
const cmd = argv[0];

if (Object.hasOwn(EDITORS, cmd ?? '')) {
  process.argv.splice(2, 1);
  await import(EDITORS[cmd]);
} else {
  await harness();
}

async function harness() {
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    process.stdout.write(`${USAGE}\n`);
    process.exit(cmd ? out.EXIT_OK : out.EXIT_USAGE);
  }

  const load = COMMANDS[cmd];
  if (!load) {
    out.usage(null, `unknown command ${cmd}`,
      Object.keys(COMMANDS).map((c) => `sw-agentic-harness ${c}`));
    process.exit(out.EXIT_USAGE);
  }

  try {
    const main = await load();
    await main(argv.slice(1));
  } catch (e) {
    if (e?.help) {
      out.usage(cmd, e.message, e.help);
      process.exit(out.EXIT_USAGE);
    }
    out.failure(cmd, e?.message ?? String(e));
    process.exit(out.EXIT_FAIL);
  }
}
