// The lock file: `.agents/sw-agentic-harness.lock` in the project root, and the
// same name and folder under `$HOME` for a `--scope user` install.
//
// This is the ownership record. JSON config files have no comments, so nothing
// in `.mcp.json` can tell us who wrote an entry — the lock does, by content
// hash. It also records what we had to create (files, containers) so that
// removal is always narrower than addition, which rules the user declined so
// we never ask twice, and the target agents of the project.
//
// It is committed with the installed files, so it carries no per-machine
// value: no timestamp, no platform, no absolute path. Two installs of the same
// package into the same layout give a byte-identical lock.

import {
  LOCK_DIR, LOCK_FILE, SUPPORTED_CONTENT, CONTENT_VERSION, PKG_NAME, PKG_VERSION,
} from './content.mjs';
import { abs, ensureDir, exists, readTextMaybe, writeAtomic } from './fsx.mjs';
import { canonical, sameValue } from './merge.mjs';
import { dirname } from 'node:path';

export class LockVersionError extends Error {}

export function lockPath(root) {
  return abs(root, LOCK_FILE);
}

/** `version` stays null until an install writes files: a lock that only holds target agents records no installed version. */
export function empty(scope) {
  return {
    schema: 1,
    content_version: CONTENT_VERSION,
    package: PKG_NAME,
    version: null,
    scope,
    targets: [],
    agents: {},
    files: {},
    dirs: [],
    created_dirs: [],
    json_pointers: [],
    rules: [],
    fences: [],
    declined: [],
    manual: [],
    foreign: [],
  };
}

/** Read the lock, or null when absent. Throws on a layout we cannot undo. */
export function read(root, scope) {
  const found = readTextMaybe(lockPath(root));
  if (found === null) return null;
  let lock;
  try {
    lock = JSON.parse(found.text);
  } catch {
    throw new LockVersionError(
      `${LOCK_FILE} is not valid JSON. Move it aside and re-run apply to rebuild it.`,
    );
  }
  if (!SUPPORTED_CONTENT.includes(lock.content_version)) {
    throw new LockVersionError(
      `${LOCK_FILE} records content_version ${lock.content_version}, which this ` +
        `version of ${PKG_NAME} (${PKG_VERSION}) does not understand.`,
    );
  }
  return { ...empty(scope), ...lock };
}

/** Write the lock. A `.agents/` folder this write creates is recorded, so `uninstall` removes it again. */
export function write(root, lock) {
  const target = lockPath(root);
  const created = !exists(dirname(target));
  const next = created && !lock.created_dirs.includes(LOCK_DIR)
    ? { ...lock, created_dirs: [...lock.created_dirs, LOCK_DIR] }
    : lock;
  ensureDir(dirname(target));
  writeAtomic(target, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

/** The project's target agents: the same list for every developer who clones it. */
export function setTargets(lock, agents) {
  return { ...lock, targets: [...new Set(agents)] };
}

/** Fold a batch of executed entries into the lock. */
export function record(lock, entries, { agent, version = PKG_VERSION } = {}) {
  const next = {
    ...lock,
    files: { ...lock.files },
    dirs: [...lock.dirs],
    created_dirs: [...(lock.created_dirs ?? [])],
    json_pointers: [...lock.json_pointers],
    rules: [...lock.rules],
    fences: [...lock.fences],
    manual: [...lock.manual],
    agents: { ...lock.agents },
  };
  for (const entry of entries) {
    if (!entry) continue;
    for (const dir of entry.created_dirs ?? []) {
      if (!next.created_dirs.includes(dir)) next.created_dirs.push(dir);
    }
    switch (entry.kind) {
      case 'file-copy':
        next.files[entry.target] = {
          host: entry.host, source: entry.source, hash: entry.hash,
          bytes: entry.bytes, created_file: entry.created_file !== false,
        };
        next.foreign = (next.foreign ?? []).filter((f) => f.target !== entry.target);
        break;
      case 'json-merge':
        if (entry.op === 'array-union') {
          upsert(next.rules, (r) => r.file === entry.target && r.pointer === entry.pointer, {
            file: entry.target, pointer: entry.pointer, values: entry.values,
            created_containers: entry.created_containers ?? [],
            created_file: entry.created_file === true,
          });
        } else {
          upsert(next.json_pointers, (p) => p.file === entry.target && p.pointer === entry.pointer, {
            file: entry.target, pointer: entry.pointer, hash: entry.hash,
            created_containers: entry.created_containers ?? [],
            created_file: entry.created_file === true,
          });
        }
        break;
      case 'toml-fence':
      case 'text-fence':
        upsert(next.fences, (f) => f.file === entry.target && f.block === entry.block, {
          file: entry.target, block: entry.block, syntax: entry.syntax,
          hash: entry.hash, created_file: entry.created_file === true,
        });
        break;
      case 'manual':
        upsert(next.manual, (m) => m.file === entry.target && m.block === entry.block, {
          file: entry.target, block: entry.block ?? null,
          remedy: entry.remedy,
        });
        break;
      default:
        break;
    }
  }
  if (agent) next.agents[agent] = { version, mode: modeOf(next, agent) ?? 'installer' };
  return next;
}

/** `installer` or `plugin` as recorded for a host; an entry without a mode reads as `installer`; null when the host has no entry. */
export function modeOf(lock, host) {
  const entry = lock?.agents?.[host];
  return entry ? entry.mode ?? 'installer' : null;
}

/** A path that was there before us, or a symlink: recorded so `uninstall` keeps it. */
export function recordForeign(lock, { target, reason }) {
  const foreign = [...(lock.foreign ?? [])];
  upsert(foreign, (f) => f.target === target, { target, reason });
  return { ...lock, foreign };
}

function upsert(list, match, value) {
  const i = list.findIndex(match);
  if (i === -1) list.push(value);
  else list[i] = value;
}

/** A rule the user removed after we added it is a decline, not a gap to refill. */
export function isDeclined(lock, file, pointer, value) {
  return lock.declined.some((d) => d.file === file && d.pointer === pointer && sameValue(d.value, value));
}

export function decline(lock, { file, pointer, value, reason }) {
  if (isDeclined(lock, file, pointer, value)) return lock;
  return {
    ...lock,
    declined: [
      ...lock.declined,
      { rule: `${pointer}/${typeof value === 'string' ? value : canonical(value)}`, file, pointer, value, reason },
    ],
  };
}

/** Everything the lock says we own, as a flat list for uninstall. */
export function entries(lock) {
  return [
    ...Object.entries(lock.files).map(([target, v]) => ({ kind: 'file-copy', target, ...v })),
    ...lock.json_pointers.map((p) => ({ kind: 'json-merge', op: 'set', target: p.file, ...p })),
    ...lock.rules.map((r) => ({ kind: 'json-merge', op: 'array-union', target: r.file, ...r })),
    ...lock.fences.map((f) => ({ kind: f.syntax === 'toml' ? 'toml-fence' : 'text-fence', target: f.file, ...f })),
  ];
}
