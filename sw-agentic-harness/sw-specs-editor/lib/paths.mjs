// Where the project starts, and which form of a path goes to whom.
//
// Two separate problems live here.
//
// 1. THE ROOT. Session state belongs at
//    `<project root>/var/.sw-agentic-harness/sw-specs-editor/<slug>/`. The root
//    is the folder the command is started in, and that folder must hold the
//    harness lock `.agents/sw-agentic-harness.lock` - the folder where the install
//    ran. Nothing walks up: a lock in a parent folder, such as a user-scope
//    `~/.agents/sw-agentic-harness.lock`, never makes that parent a root.
//
//      --root <path>  >  the current folder, if it holds the lock  >  refusal
//
//    The detached server is started with `--root`, so the CLI and the agent that
//    drives it agree on one root whatever their working directories.
//
// 2. WHICH FORM. Paths the agent acts on are absolute and canonical, so they
//    resolve from any working directory. Paths a human or a diff reads are
//    project-relative, so transcripts and fixtures stay portable. Both forms
//    are emitted; neither is inferred from the other by the reader.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const LOCK_REL = '.agents/sw-agentic-harness.lock';
export const STATE_REL = 'var/.sw-agentic-harness/sw-specs-editor';

/** A refusal the CLI prints as one clear message and exits 2 on, without a stack. */
export class RootError extends Error {
  constructor(message) { super(message); this.name = 'RootError'; this.exitCode = 2; }
}

/**
 * Absolute, symlink-resolved path, for a file that need not exist yet.
 *
 * `fs.realpathSync` throws on a missing path, but `--doc` legitimately names a
 * spec that has not been written (the page offers "Create tech spec"). So the
 * nearest existing ancestor is canonicalised and the missing tail re-appended:
 * the answer is stable whether or not the file exists, which is what makes it
 * usable as a session identity.
 */
export function canonical(p, cwd = process.cwd()) {
  const abs = path.resolve(cwd, p);
  let head = abs;
  const tail = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(head), ...tail);
    } catch {
      const parent = path.dirname(head);
      if (parent === head) return abs;   // reached the filesystem root, nothing to resolve
      tail.unshift(path.basename(head));
      head = parent;
    }
  }
}

/** Whether `dir` holds a project-scope harness lock; a user-scope lock never counts. */
function holdsProjectLock(dir) {
  let text;
  try { text = fs.readFileSync(path.join(dir, LOCK_REL), 'utf8'); } catch { return false; }
  try { if (JSON.parse(text)?.scope === 'user') return false; } catch { /* unreadable lock: the folder still holds one */ }
  return true;
}

/**
 * The project root for this command: `--root`, else the current folder when it
 * holds the lock. Anything else is refused with one message.
 */
export function resolveRoot({ rootFlag = '', cwd = process.cwd() } = {}) {
  if (rootFlag) return canonical(rootFlag, cwd);
  const here = canonical(cwd, cwd);
  if (here === canonical(os.homedir(), cwd) || !holdsProjectLock(here)) {
    throw new RootError(`${here} is not a harness project folder: it holds no project ${LOCK_REL}\nnext_step: run the command from the folder where the harness install ran, or pass --root <folder>`);
  }
  return here;
}

/** Absolute folder holding every session of this tool under `root`. */
export function stateDir(root) { return path.join(root, ...STATE_REL.split('/')); }

/** Project-relative, forward slashes, for display and logs. Absolute if outside the root. */
export function display(root, abs) {
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return abs;
  return rel.split(path.sep).join('/');
}

/** Absolute form of a project-relative path. The inverse of `display`. */
export function absolute(root, rel) {
  return path.resolve(root, rel);
}

/**
 * Guard against a document that does not belong to the root in play.
 *
 * Returns an error message, or null when the pair is coherent. Reported as a
 * usage error rather than silently opening a second session somewhere else.
 */
export function outsideRoot(root, docAbs) {
  const rel = path.relative(root, docAbs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return `${docAbs} is not inside the project root ${root}\nnext_step: run the command from the project, or pass --root <path>`;
  }
  return null;
}

/**
 * Finish a parsed option object: canonicalise its document(s), then resolve the
 * root (`--root`, else the current folder holding the lock).
 *
 * Handles `doc` (one path) and `docs` (the server's list).
 */
export function settle(o, { cwd = process.cwd() } = {}) {
  if (Array.isArray(o.docs)) o.docs = o.docs.map(d => canonical(d, cwd));
  // `--doc` is a document path in every command: the path both identifies the
  // session and says which file.
  if (typeof o.doc === 'string' && o.doc) o.doc = canonical(o.doc, cwd);
  o.root = resolveRoot({ rootFlag: o.rootFlag || '', cwd });
  return o;
}
