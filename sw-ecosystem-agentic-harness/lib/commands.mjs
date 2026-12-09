// status / plan / apply / uninstall.
//
// Error aggregation lives here: each agent is planned and applied inside its
// own try, failures accumulate, and the process fails only after every agent
// has been attempted. One unwritable agent must not abort the others.

import { homedir } from 'node:os';
import { resolve } from 'node:path';
import * as out from './out.mjs';
import {
  CONTENT_VERSION, LOCK_DIR as LOCK_DIR_LEGACY, LOCK_FILE, PKG_NAME, PKG_VERSION, agents,
  lockDir, lockFile, lockNeedsGitignore, skills,
} from './content.mjs';
import { exists, isWritable, abs, hasSymlink, lexists, linkedPath, removePath } from './fsx.mjs';
import { AGENTS, buildEntryPlan, buildPlan, detectAll, hookDescriptions, installedCounts, skillsDir } from './hosts.mjs';
import { staleEntries } from './entry-files.mjs';
import * as lockfile from './lock.mjs';
import { dedupe, execute, isWritableState, preview, pruneDirs, revert } from './actions.mjs';
import { leftInPlace } from './left-in-place.mjs';
import { purge } from './purge.mjs';
import { askAgents } from './prompt.mjs';
import * as settings from './settings.mjs';
import { RESTART } from './render.mjs';
import { dirname } from 'node:path';

const RUN = 'sw-ecosystem-agentic-harness';

class UsageError extends Error {
  constructor(message, help) { super(message); this.help = help; }
}

/** Parse the flags every command shares. */
export function buildContext(argv, command) {
  const agents = [];
  let scope = 'project';
  let root = process.cwd();
  let yes = false;
  let projectWiki;
  let asJson = false;
  let verbose = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--yes' || arg === '-y') { yes = true; continue; }
    if (arg === '--json') { asJson = true; continue; }
    if (arg === '--verbose') { verbose = true; continue; }
    if (arg === '--agent' && command === 'uninstall') {
      throw new UsageError('unknown option --agent: uninstall covers every agent; nothing was removed',
        [`${RUN} uninstall --yes`, `${RUN} agents`]);
    }
    if (arg === '--agent') {
      const value = argv[++i];
      if (!AGENTS.includes(value)) {
        throw new UsageError(`unknown --agent ${value ?? '(missing)'}`,
          AGENTS.map((a) => `${RUN} ${command} --agent ${a}`));
      }
      agents.push(value);
      continue;
    }
    if (arg === '--scope') {
      const value = argv[++i];
      if (value !== 'project' && value !== 'user') {
        throw new UsageError(`unknown --scope ${value ?? '(missing)'}`,
          [`${RUN} ${command} --scope project`, `${RUN} ${command} --scope user`]);
      }
      scope = value;
      continue;
    }
    if (arg === '--root') { root = argv[++i] ?? root; continue; }
    if (arg === '--project-wiki') { projectWiki = argv[++i]; continue; }
    throw new UsageError(`unknown option ${arg}`, [`${RUN} guide`, `${RUN} ${command}`]);
  }

  out.setFormat(asJson ? 'json' : 'human');
  out.setVerbose(verbose);

  // User scope writes under $HOME; project scope stays in the repository.
  if (scope === 'user') root = homedir();
  root = resolve(root);
  if (!exists(root)) throw new UsageError(`--root does not exist: ${root}`, [`${RUN} ${command} --root .`]);

  return {
    root, scope, yes, projectWiki, json: asJson, verbose,
    // Empty means "nothing chosen yet" — resolveAgents() applies the
    // per-command fallback once the lock (and, for apply/install, a TTY)
    // is available to consult.
    agents: [...new Set(agents)],
    platform: process.platform,
    version: PKG_VERSION,
    lock: null,
  };
}

/**
 * The agent-resolution chain every write command shares:
 *   1. `--agent` given → use exactly those. No question.
 *   2. else agents are anchored (lib/settings.mjs) → use them. The choice was
 *      already made. No question.
 *   3. else a lock already records agents → reuse them. A legacy install; a
 *      lock written before the rename records them under `hosts`, which
 *      lib/lock.mjs reads either way.
 *   4. else a TTY is attached (apply/install only) → ask, via lib/prompt.mjs;
 *      Enter takes the detected agents.
 *   5. else → UsageError, exit 2, `help` lists the four runnable commands.
 *
 * `source` says which step answered; apply anchors the answer of 1 and 4.
 * `status` takes steps 1-2, then every agent. `plan` writes
 * nothing, so it never reaches step 4: steps 1-3, then it previews all four.
 *
 * Call after `loadLock(ctx)` so `ctx.lock` is populated for step 2.
 */
async function resolveAgents(ctx, command) {
  if (ctx.agents.length) return { agents: [...new Set(ctx.agents)], chosen: true, source: 'flag' };

  const anchored = settings.read(ctx.root)?.agents ?? [];
  if (anchored.length) return { agents: anchored, chosen: true, source: 'settings' };
  if (command === 'status') return { agents: [...AGENTS], chosen: true, source: 'all' };

  const recorded = ctx.lock?.agents ? Object.keys(ctx.lock.agents) : [];
  if (recorded.length) return { agents: recorded, chosen: true, source: 'lock' };

  if (command === 'plan') return { agents: [...AGENTS], chosen: false, source: 'all' };

  if (process.stdin.isTTY) {
    const detected = (await detectAll(ctx)).filter((d) => d.detected).map((d) => d.id);
    const chosen = await askAgents(AGENTS, detected);
    if (chosen) return { agents: chosen, chosen: true, source: 'picker' };
  }
  throw new UsageError(
    'no --agent given, no anchored target agents, this repository has no recorded install, and there is no terminal to ask which coding agent(s) to use',
    AGENTS.map((a) => `${RUN} ${command} --agent ${a}`),
  );
}

function head(ctx, extra = {}) {
  return {
    version: PKG_VERSION, content_version: CONTENT_VERSION,
    scope: ctx.scope, root: ctx.root, ...extra,
  };
}

function loadLock(ctx) {
  ctx.lock = lockfile.read(ctx.root, ctx.scope);
  return ctx.lock;
}

/**
 * Preview every action for the selected agents, aggregating per-agent failures.
 *
 * Entry files are resolved once for the selected agents plus the ones the lock
 * already records, so a narrowed run never drops another agent's block.
 */
function previewAll(ctx) {
  const errors = [];
  const actions = [];
  const previewOne = (host, action) => {
    try {
      actions.push(preview(action, ctx));
    } catch (e) {
      errors.push({ host, target: action.target, error: e.message });
    }
  };
  for (const host of ctx.agents) {
    try {
      const forHost = dedupe(buildPlan({ ...ctx, agents: [host], selectedAgents: ctx.agents }));
      for (const action of forHost) previewOne(host, action);
    } catch (e) {
      errors.push({ host, error: e.message });
    }
  }
  let files = [];
  let warnings = [];
  try {
    const covered = [...new Set([...ctx.agents, ...Object.keys(ctx.lock?.agents ?? {})])];
    const entry = buildEntryPlan(ctx, covered);
    files = entry.files;
    warnings = entry.warnings;
    for (const action of entry.actions) previewOne(action.host, action);
  } catch (e) {
    errors.push({ host: 'shared', error: e.message });
  }
  const stale = ctx.scope === 'user' ? [] : staleEntries(ctx.lock, files);
  return { actions: dedupe(actions), errors, warnings, stale };
}

function summarise(actions) {
  const s = { create: 0, update: 0, unchanged: 0, drift: 0, conflict: 0, manual: 0 };
  for (const a of actions) if (a.state in s) s[a.state] += 1;
  return s;
}

/** Strip the fields that are machinery, not result. A text fence keeps its body: it is what the user is asked to approve. */
function publicAction(a) {
  const { doc, fmt, body, value, conflict, newly_declined: nd, absolute, entry, ...rest } = a;
  return a.kind === 'text-fence' ? { ...rest, body } : rest;
}

/** The entry-file rows: what is written where, for which agents, and why. */
function entryFiles(actions, stale) {
  const rows = actions.filter((a) => a.entry).map((a) => ({
    target: a.target,
    change: a.state === 'create' ? (a.created_file === false ? 'append' : 'create') : a.state,
    reaches: a.entry.reaches,
    reason: a.entry.reason,
    ...(a.kind === 'text-fence' ? { body: a.body } : {}),
  }));
  for (const e of stale) {
    rows.push({ target: e.target, change: 'remove', reaches: [], reason: 'no agent reads this file any more' });
  }
  return rows;
}

/** The SubagentStart hooks for the selected agents, with the state of each registration. */
function hooksReport(ids, actions) {
  return hookDescriptions(ids).map(({ host, ...hook }) => ({
    ...hook,
    state: actions.find((a) => a.host === host && a.target === hook.file && a.pointer === `/hooks/${hook.event}`)?.state ?? null,
  }));
}

/** Remove the router blocks the current resolution no longer wants. */
function retire(stale, lock, ctx, errors) {
  const retired = [];
  for (const entry of stale) {
    try {
      const result = revert(entry, ctx);
      if (result.state === 'kept') continue;
      lock = entry.kind === 'file-copy'
        ? { ...lock, files: Object.fromEntries(Object.entries(lock.files).filter(([t]) => t !== entry.target)) }
        : { ...lock, fences: lock.fences.filter((f) => !(f.file === entry.target && f.block === entry.block)) };
      if (entry.kind === 'file-copy') pruneDirs([dirname(entry.target)], ctx);
      retired.push({ target: entry.target, detail: 'removed — no selected agent reads this file any more' });
    } catch (e) {
      errors.push({ target: entry.target, error: e.message });
    }
  }
  return { lock, retired };
}

function detectedOf(detections) {
  return detections.filter((d) => d.detected).map((d) => ({ id: d.id, evidence: d.evidence }));
}

/** The anchored targets as every result reports them. */
function targetsOf(root, anchored) {
  return {
    agents: anchored?.agents ?? [],
    source: anchored ? 'settings' : 'none',
    settings_file: settings.settingsFile(root),
  };
}

// ------------------------------------------------------------------ agents

/**
 * Read or anchor the target agents. Detection only yields `candidates`; the
 * write touches the settings file and nothing else.
 */
export async function agentsCommand(argv) {
  const ctx = buildContext(argv, 'agents');
  const candidates = (await detectAll(ctx)).filter((d) => d.detected).map((d) => d.id);
  let anchored = settings.read(ctx.root);
  if (ctx.agents.length && linkedPath(ctx.root, settings.settingsFile(ctx.root))) {
    return out.failure('agents', `${settings.settingsFile(ctx.root)} is at or under a symlink, which install never writes through`, {
      next_step: `Replace the symlink with a real folder, then re-run \`${RUN} agents --agent <id>\`.`,
      help: [`${RUN} status`],
    });
  }
  if (ctx.agents.length) {
    const same = ctx.agents.length === candidates.length && ctx.agents.every((a) => candidates.includes(a));
    anchored = settings.write(ctx.root, ctx.agents, same ? 'detected' : 'chosen');
  }
  return out.ok('agents', head(ctx, {
    next_step: anchored
      ? `Target agents: ${anchored.agents.join(', ')}. Run \`${RUN} status\` to check them.`
      : `Nothing is anchored — run \`${RUN} agents --agent <id>\` (candidates: ${candidates.join(', ') || 'none'}).`,
    help: [`${RUN} status`, ...AGENTS.map((a) => `${RUN} agents --agent ${a}`)],
    targets: targetsOf(ctx.root, anchored),
    candidates,
  }));
}

// ------------------------------------------------------------------ status

export async function status(argv) {
  const ctx = buildContext(argv, 'status');
  let lock = null;
  try { lock = loadLock(ctx); } catch (e) {
    if (e instanceof lockfile.LockVersionError) {
      return out.failure('status', e.message, {
        next_step: `Upgrade the package: npm i -D ${PKG_NAME}@latest`,
        help: [`npm i -D ${PKG_NAME}@latest`, `${RUN} status`],
      });
    }
    throw e;
  }
  const resolved = await resolveAgents(ctx, 'status');
  ctx.agents = resolved.agents;
  // Untargeted only means something once a choice exists (`--agent` or anchored).
  const narrowed = resolved.source === 'flag' || resolved.source === 'settings';
  const anchored = settings.read(ctx.root);

  const detections = await detectAll(ctx);
  const { actions, errors, warnings, stale } = previewAll(ctx);

  const agentStates = detections.map((d) => {
    const mine = actions.filter((a) => a.host === d.id || a.host === 'shared');
    const targeted = !narrowed || ctx.agents.includes(d.id);
    let state = 'absent';
    if (!targeted) state = 'not-targeted';
    else if (d.detected) {
      const pending = mine.filter((a) => isWritableState(a.state));
      const bad = mine.filter((a) => a.state === 'conflict' || a.state === 'drift');
      if (bad.length) state = bad.some((a) => a.state === 'conflict') ? 'conflict' : 'drift';
      else if (pending.length === 0) state = 'ok';
      else state = lock?.agents?.[d.id] ? 'drift' : 'not-installed';
    }
    return {
      id: d.id, detected: d.detected, evidence: d.evidence, targeted, marker: d.marker, writable: d.writable,
      skills_dir: skillsDir(d.id, ctx),
      installed: installedCounts(d.id, ctx), state, notes: d.notes,
    };
  });

  // `drift[]` carries conflicts too; `state` says which, so a file someone
  // else wrote is not reported back to the user as their own edit.
  const drift = actions.filter((a) => a.state === 'drift' || a.state === 'conflict').map((a) => ({
    target: a.target, state: a.state, expected: a.hash ?? null, actual: a.prior ?? null,
    reason: a.reason, remedy: a.remedy,
  }));

  const pending = actions.filter((a) => isWritableState(a.state)).length;
  const worst = ['conflict', 'drift', 'not-installed', 'ok', 'absent']
    .find((s) => agentStates.some((a) => a.state === s)) ?? 'absent';
  const candidates = detections.filter((d) => d.detected).map((d) => d.id);

  let next = pending
    ? `Run \`${RUN} plan\` to see the ${pending} change(s) needed, then \`${RUN} apply --yes\`.`
    : `Nothing to do — the harness is installed and up to date. Run \`${RUN} plan\` any time to re-check.`;
  if (!anchored) {
    next = `No target agents are anchored yet — run \`${RUN} agents --agent <id>\` (candidates: ${candidates.join(', ') || 'none'}). ${next}`;
  }

  return out.ok('status', head(ctx, {
    installed_version: lock?.version ?? null,
    state: worst,
    next_step: next,
    targets: targetsOf(ctx.root, anchored),
    candidates,
    lock_file: lockFile(ctx.root),
    help: [`${RUN} plan`, `${RUN} apply --yes`, `${RUN} guide`],
    inventory: { skills: skills().length, agents: agents().length },
    detected: detectedOf(detections),
    entry_files: entryFiles(actions, stale),
    hooks: hooksReport(ctx.agents, actions),
    warnings,
    agents: agentStates, drift,
    declined: lock?.declined ?? [],
    manual: lock?.manual ?? [],
    errors,
  }));
}

// -------------------------------------------------------------------- plan

export async function plan(argv) {
  const ctx = buildContext(argv, 'plan');
  try { loadLock(ctx); } catch (e) {
    if (e instanceof lockfile.LockVersionError) {
      return out.failure('plan', e.message, {
        next_step: `Upgrade the package: npm i -D ${PKG_NAME}@latest`,
        help: [`npm i -D ${PKG_NAME}@latest`],
      });
    }
    throw e;
  }
  const { agents: chosenAgents, chosen } = await resolveAgents(ctx, 'plan');
  ctx.agents = chosenAgents;
  const { actions, errors, warnings, stale } = previewAll(ctx);
  const summary = summarise(actions);
  const changes = summary.create + summary.update + stale.length;
  const detections = await detectAll(ctx);

  let next = chosen ? '' : 'No --agent given and no existing install found, so this previews all four agents. ';
  next += changes
    ? `Nothing was written. Run \`${RUN} apply --yes\` to perform the ${changes} change(s).`
      + (summary.conflict || summary.manual
        ? ` The ${summary.conflict} conflict(s) and ${summary.manual} manual step(s) will be reported again and left to you.`
        : '')
    : `Nothing to do — every target is already up to date.`;

  return out.ok('plan', head(ctx, {
    summary, next_step: next,
    help: [`${RUN} apply --yes`, ...ctx.agents.map((a) => `${RUN} apply --yes --agent ${a}`)],
    detected: detectedOf(detections),
    entry_files: entryFiles(actions, stale),
    hooks: hooksReport(ctx.agents, actions),
    warnings,
    actions: actions.map(publicAction),
    errors,
  }));
}

// ------------------------------------------------------------------- apply

export async function apply(argv, label = 'apply') {
  const ctx = buildContext(argv, label);
  if (!ctx.yes) {
    return out.usage(label, 'apply refuses to write without --yes',
      [`${RUN} plan`, `${RUN} apply --yes`]);
  }

  let lock;
  try { lock = loadLock(ctx) ?? lockfile.empty(ctx.scope); } catch (e) {
    if (e instanceof lockfile.LockVersionError) {
      return out.failure(label, e.message, {
        next_step: `Upgrade the package: npm i -D ${PKG_NAME}@latest`,
        help: [`npm i -D ${PKG_NAME}@latest`],
      });
    }
    throw e;
  }
  const resolved = await resolveAgents(ctx, label);
  ctx.agents = resolved.agents;

  // An apply we cannot record is an apply we cannot undo. Refuse up front
  // rather than leave the user with files and no way back.
  if (!isWritable(abs(ctx.root, lockFile(ctx.root)))) {
    return out.failure(label, `cannot write the lock file at ${lockFile(ctx.root)}`, {
      next_step: `Make ${ctx.root} writable, then re-run \`${RUN} apply --yes\`.`,
      help: [`${RUN} status`],
    });
  }

  if (linkedPath(ctx.root, lockFile(ctx.root))) {
    return out.failure(label, `${lockFile(ctx.root)} is at or under a symlink, which install never writes through`, {
      next_step: `Replace the symlink with a real folder, then re-run \`${RUN} apply --yes\`.`,
      help: [`${RUN} status`],
    });
  }

  // Migration: a lock that used to live in the repository root carried a
  // managed `.gitignore` line. Under `var/` the recipe ignores it already, so
  // that line is ours to take back rather than leave behind as litter.
  const staleIgnore = !lockNeedsGitignore(ctx.root)
    && (lock.fences ?? []).find((f) => f.file === '.gitignore' && f.block === 'lock');
  const migrated = [];
  if (staleIgnore) {
    try {
      const result = revert({ kind: 'text-fence', target: '.gitignore', ...staleIgnore }, ctx);
      if (result.state !== 'kept') {
        lock = { ...lock, fences: lock.fences.filter((f) => f !== staleIgnore) };
        migrated.push({
          target: '.gitignore',
          detail: `removed the managed \`${LOCK_DIR_LEGACY}/\` line — the lock now lives in ${lockDir(ctx.root)}/, which this project already ignores`,
        });
      }
    } catch {
      // Cosmetic. An apply that installed everything must not fail over a
      // line we were trying to tidy away.
    }
  }

  const { actions, errors, stale } = previewAll(ctx);
  const retiring = retire(stale, lock, ctx, errors);
  lock = retiring.lock;
  const results = [];
  const perAgent = new Map(ctx.agents.map((a) => [a, { id: a, created: 0, updated: 0, unchanged: 0, failed: 0 }]));
  const manual = [];

  for (const action of actions) {
    const bucket = perAgent.get(action.host) ?? perAgent.get(ctx.agents[0]);
    if (action.state === 'manual') {
      manual.push({ target: action.target, reason: action.reason, remedy: action.remedy });
      results.push({ ...publicAction(action), state: 'manual' });
      continue;
    }
    if (!isWritableState(action.state)) {
      if (action.state === 'unchanged' && bucket) bucket.unchanged += 1;
      results.push(publicAction(action));
      continue;
    }
    try {
      const entry = execute(action, ctx);
      lock = lockfile.record(lock, [entry], { agent: action.host === 'shared' ? undefined : action.host });
      if (bucket) bucket[action.state === 'create' ? 'created' : 'updated'] += 1;
      results.push({ ...publicAction(action), state: action.state === 'create' ? 'created' : 'updated' });
    } catch (e) {
      if (bucket) bucket.failed += 1;
      errors.push({ host: action.host, target: action.target, error: e.message });
      results.push({ ...publicAction(action), state: 'failed', reason: e.message });
    }
  }

  // Rules the user deleted after we installed them are declines, not gaps.
  for (const action of actions) {
    for (const value of action.newly_declined ?? []) {
      lock = lockfile.decline(lock, {
        file: action.target, pointer: action.pointer, value,
        reason: 'removed by the user after install',
      });
    }
  }
  // Files and symlinks the user had first stay theirs; `uninstall` keeps them.
  for (const action of actions) {
    if (action.foreign) lock = lockfile.recordForeign(lock, { target: action.target, reason: action.foreign === 'symlink' ? 'symlink — yours, not touched' : 'existed before install — yours' });
  }
  for (const entry of manual) {
    lock = lockfile.record(lock, [{ kind: 'manual', target: entry.target, remedy: entry.remedy }]);
  }
  for (const agent of ctx.agents) {
    lock = { ...lock, agents: { ...lock.agents, [agent]: { installed_at: new Date().toISOString(), version: PKG_VERSION } } };
  }
  lockfile.write(ctx.root, lock);
  settings.migrate(ctx.root);
  // The first explicit choice becomes the project's target agents.
  if ((resolved.source === 'flag' && !settings.read(ctx.root)) || resolved.source === 'picker') {
    settings.write(ctx.root, ctx.agents, 'chosen');
  }

  const summary = {
    created: results.filter((r) => r.state === 'created').length,
    updated: results.filter((r) => r.state === 'updated').length,
    unchanged: results.filter((r) => r.state === 'unchanged').length,
    conflict: results.filter((r) => r.state === 'conflict').length,
    drift: results.filter((r) => r.state === 'drift').length,
    manual: manual.length,
    failed: results.filter((r) => r.state === 'failed').length,
  };

  const help = ctx.agents.map((a) => RESTART[a]).filter(Boolean);
  help.push(`${RUN} status`);

  let next = summary.failed
    ? `${summary.failed} change(s) failed — see \`errors\`. Fix those, then re-run \`${RUN} apply --yes\`.`
    : `Restart the coding agents listed in \`help\` so they pick up the new skills, sub-agents and MCP servers.`
      + (manual.length ? ` Then finish the ${manual.length} manual step(s) in \`manual\`.` : '');

  const body = head(ctx, {
    summary, lock_file: lockFile(ctx.root), next_step: next, help,
    agents: [...perAgent.values()], actions: results, manual, errors,
    ...(migrated.length ? { migrated } : {}),
    ...(retiring.retired.length ? { retired: retiring.retired } : {}),
  });
  return summary.failed ? out.failure(label, `${summary.failed} change(s) failed`, body) : out.ok(label, body);
}

/** `install` is `apply --yes`: typing the verb is the consent. */
export const install = (argv) => apply(['--yes', ...argv], 'install');

// --------------------------------------------------------------- uninstall

export async function uninstall(argv) {
  const ctx = buildContext(argv, 'uninstall');
  if (!ctx.yes) {
    return out.usage('uninstall', 'uninstall refuses to write without --yes',
      [`${RUN} status`, `${RUN} uninstall --yes`]);
  }

  let lock;
  try { lock = loadLock(ctx); } catch (e) {
    if (e instanceof lockfile.LockVersionError) {
      return out.failure('uninstall', e.message, {
        next_step: `Upgrade the package: npm i -D ${PKG_NAME}@latest`,
        help: [`npm i -D ${PKG_NAME}@latest`],
      });
    }
    throw e;
  }

  if (!lock) {
    // No record means no evidence of what we own. Guessing here would delete
    // someone else's files, so it does nothing and says so.
    return out.ok('uninstall', head(ctx, {
      summary: { removed: 0, reverted: 0, kept: 0, missing: 0, purged: 0, failed: 0 },
      next_step: `Nothing to remove — no ${lockFile(ctx.root)} was found, so this repository has no recorded install.`,
      help: [`${RUN} status`],
      kept: [], left_in_place: [], missing: [], purged: [], errors: [],
    }));
  }

  const kept = [];
  const missing = [];
  const errors = [];
  let removed = 0;
  let reverted = 0;
  const survivors = [];

  // A folder that is wholly ours (`sw-*`) goes whole, unless a symlink sits inside or behind it.
  // Every other folder install created is shared: it goes only once empty (see `pruneDirs` below).
  const created = lock.created_dirs ?? [];
  const wholeOurs = (dir) => dir.includes('/') && dir.split('/').pop().startsWith('sw-');
  const gone = [];
  const keptDirs = [];
  for (const dir of created.filter(wholeOurs).sort((a, b) => a.length - b.length)) {
    try {
      if (!lexists(abs(ctx.root, dir)) || gone.some((g) => dir.startsWith(`${g}/`)) || keptDirs.some((k) => dir.startsWith(`${k}/`))) continue;
      const result = linkedPath(ctx.root, dir) || hasSymlink(abs(ctx.root, dir)) ? 'kept' : removePath(ctx.root, dir, 'tree');
      if (result === 'kept') {
        keptDirs.push(dir);
        kept.push({ state: 'kept', target: dir, reason: 'symlink — yours, not touched' });
      } else if (result === 'removed') { gone.push(dir); removed += 1; }
    } catch (e) {
      errors.push({ target: dir, error: e.message });
    }
  }
  const under = (list, target) => list.some((d) => target.startsWith(`${d}/`));

  for (const entry of lockfile.entries(lock)) {
    if (under(gone, entry.target) || under(keptDirs, entry.target)) continue;
    try {
      const result = revert(entry, ctx);
      if (result.state === 'removed') removed += 1;
      else if (result.state === 'reverted') reverted += 1;
      else if (result.state === 'kept') kept.push(result);
      else missing.push(result);
    } catch (e) {
      errors.push({ target: entry.target, error: e.message });
      survivors.push(entry);
    }
  }

  // Editor skills, tool state and temp files go by fixed path.
  const { purged, kept: purgeKept, errors: purgeErrors } = purge(ctx);
  kept.push(...purgeKept);
  errors.push(...purgeErrors);
  // Files the user had first, and symlinks, were never written; a path already listed is not repeated.
  for (const f of lock.foreign ?? []) {
    if (!kept.some((k) => k.target === f.target) && stillThere(ctx.root, f.target)) kept.push({ state: 'kept', target: f.target, reason: f.reason });
  }

  const prunedDirs = pruneDirs([...(lock.dirs ?? []), ...created.filter((d) => !wholeOurs(d))], ctx);
  // A folder install created that is still there stays for a reason.
  for (const dir of created) {
    if (stillThere(ctx.root, dir) && !linkedPath(ctx.root, dir) && !kept.some((k) => k.target === dir)) {
      kept.push({ state: 'kept', target: dir, reason: dir.includes('/') ? 'holds your files' : 'top-level folder — never removed' });
    }
  }
  const failed = errors.length;
  if (!failed) pruneTargets(ctx.root, kept);

  if (failed === 0) {
    // Nothing errored, so the lock has nothing left to describe. `sw-setup`'s note
    // of declined editors lives beside the lock.
    removeUnlinked(ctx.root, [lockFile(ctx.root), LOCK_FILE, ...[lockDir(ctx.root), LOCK_DIR_LEGACY].map((d) => `${d}/sw-setup-editors.json`), `${LOCK_DIR_LEGACY}/sw-ecosystem-agentic-harness.json`], kept);
    // `pruneDirs` never touches a top-level directory; `.sw-ai-sdk` and
    // `var/sw-ai-sdk` are ours, and an empty one left behind is clutter.
    for (const dir of [lockDir(ctx.root), LOCK_DIR_LEGACY]) removePath(ctx.root, dir, 'empty-dir');
  } else if (linkedPath(ctx.root, lockFile(ctx.root))) {
    kept.push({ state: 'kept', target: lockFile(ctx.root), reason: 'symlink — yours, not touched' });
  } else {
    // Keep a lock describing exactly what failed, so a re-run resumes.
    lockfile.write(ctx.root, rebuild(lock, survivors));
  }

  const left = leftInPlace({ root: ctx.root, scope: ctx.scope });
  const body = head(ctx, {
    summary: { removed, reverted, kept: kept.length, missing: missing.length, purged: purged.length, failed },
    next_step: failed
      ? `${failed} item(s) could not be removed — see \`errors\`.`
      : `Restart your coding agent(s).` + (kept.length ? ` ${kept.length} item(s) were kept — yours, or could not be rewritten — see \`kept\`.` : '')
      + (left.length ? ` ${left.length} item(s) stay — see \`left_in_place\`.` : ''),
    help: [...AGENTS.map((a) => RESTART[a]).filter(Boolean), `${RUN} status`],
    kept, left_in_place: left, missing, purged, pruned_dirs: prunedDirs, errors,
  });
  return failed ? out.failure('uninstall', `${failed} item(s) could not be removed`, body) : out.ok('uninstall', body);
}

/** Whether anything sits at the path; an unreadable path counts as absent. */
function stillThere(root, rel) {
  try { return lexists(abs(root, rel)); } catch { return false; }
}

/** Delete the files that exist and are not at or under a symlink; list a symlinked one as kept. */
function removeUnlinked(root, rels, kept) {
  for (const rel of rels) {
    if (removePath(root, rel) === 'kept' && !kept.some((k) => k.target === rel)) kept.push({ state: 'kept', target: rel, reason: 'symlink — yours, not touched' });
  }
}

/** Drop every agent from the targets file, unless it sits at or under a symlink. */
function pruneTargets(root, kept) {
  const rel = settings.settingsFile(root);
  if (!linkedPath(root, rel)) { settings.prune(root, AGENTS); return; }
  if (stillThere(root, rel)) kept.push({ state: 'kept', target: rel, reason: 'symlink — yours, not touched' });
}

function rebuild(lock, survivors) {
  const files = {};
  const json_pointers = [];
  const rules = [];
  const fences = [];
  for (const entry of survivors) {
    if (entry.kind === 'file-copy') files[entry.target] = { host: entry.host, source: entry.source, hash: entry.hash, bytes: entry.bytes, created_file: entry.created_file };
    else if (entry.kind === 'json-merge' && entry.op === 'array-union') rules.push(entry);
    else if (entry.kind === 'json-merge') json_pointers.push(entry);
    else fences.push(entry);
  }
  return { ...lock, files, json_pointers, rules, fences, agents: {} };
}

export { UsageError };
