// Mode changes for Claude Code: the installer copy in the repository versus the plugin.
//
// Switching removes only what the lock says the installer wrote for the host,
// and only what nobody edited. Edited files stay on disk and in the lock, so
// `uninstall` still removes them; they are reported as `kept`.

import { claudeSettings, hooks } from './content.mjs';
import { abs, hashFile, lexists, readMaybe } from './fsx.mjs';
import { pruneDirs, revert } from './actions.mjs';
import * as lockfile from './lock.mjs';

/** Every parent folder of a repository-relative path, shallowest first. */
function ancestors(target) {
  const parts = target.split('/');
  const dirs = [];
  for (let i = 1; i < parts.length; i += 1) dirs.push(parts.slice(0, i).join('/'));
  return dirs;
}

/** Remove the unedited lock-owned file copies `select` picks; keep and report the rest. */
function releaseFiles(lock, ctx, select) {
  const files = { ...lock.files };
  const removed = [];
  const kept = [];
  const errors = [];
  const touched = [];
  for (const [target, value] of Object.entries(lock.files)) {
    if (!select(target, value)) continue;
    try {
      const current = readMaybe(abs(ctx.root, target));
      if (current !== null && hashFile(current, target) !== value.hash) {
        kept.push({ state: 'kept', target, reason: 'edited after install — yours now; uninstall still removes it' });
        continue;
      }
      const result = revert({ kind: 'file-copy', target, ...value }, ctx);
      if (result.state === 'kept') { kept.push(result); continue; }
      delete files[target];
      touched.push(target);
      if (result.state === 'removed') removed.push(target);
    } catch (e) {
      errors.push({ target, error: e.message });
    }
  }
  const candidates = [...new Set(touched.flatMap(ancestors))].filter((d) => (lock.created_dirs ?? []).includes(d));
  const pruned = pruneDirs(candidates, ctx);
  const created_dirs = (lock.created_dirs ?? []).filter((d) => !candidates.includes(d) || lexists(abs(ctx.root, d)));
  return { lock: { ...lock, files, created_dirs }, removed, kept, errors, pruned };
}

/**
 * Claude Code goes from installer to plugin mode: its skill and sub-agent
 * copies, the hook script, the hook registration and the plugin switch leave.
 */
export function switchToPlugin(lock, ctx) {
  const hook = hooks()['claude-code'];
  const switchPointers = claudeSettings().pluginSwitch.map((s) => s.pointer);
  const released = releaseFiles(lock, ctx, (target, value) => value.host === 'claude-code');
  let next = released.lock;
  const kept = [...released.kept];
  const errors = [...released.errors];
  const mine = (e) => e.target === hook.file
    && (e.pointer === `/hooks/${hook.event}` || switchPointers.includes(e.pointer));
  const dropped = [];
  for (const entry of lockfile.entries(next).filter((e) => e.kind === 'json-merge' && mine(e))) {
    try {
      const result = revert(entry, ctx);
      if (result.state === 'kept') kept.push(result);
      else dropped.push(entry);
    } catch (e) {
      errors.push({ target: entry.target, error: e.message });
    }
  }
  const gone = (e) => dropped.some((d) => d.target === e.file && d.pointer === e.pointer);
  next = { ...next, rules: next.rules.filter((r) => !gone(r)), json_pointers: next.json_pointers.filter((p) => !gone(p)) };
  return { lock: next, removed: released.removed, kept, errors };
}

/** Back to installer mode: the Cursor copies made for the plugin-mode run leave again, once Claude Code's trees exist. */
export function dropCursorCopies(lock, ctx) {
  const released = releaseFiles(lock, ctx, (target, value) => value.host === 'cursor' && /^\.cursor\/(skills|agents)\//.test(target));
  return { lock: released.lock, removed: released.removed, kept: released.kept, errors: released.errors };
}
