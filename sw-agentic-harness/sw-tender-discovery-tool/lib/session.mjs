// Finding the running session.
//
// The agent never passes `--session <url>`: a session is identified by the
// document it edits. `session.lock` inside `<slug>/session/` of the tool's state folder is the only
// cross-process handshake, and a lock is only believed once the server behind
// it answers, so a stale lock from a killed server never resolves.

import fs from 'node:fs';
import path from 'node:path';
import { stateDir } from './paths.mjs';

/** Read `session.lock` without deciding whether the server behind it is alive. */
export function readLock(sessionDir) {
  try { return JSON.parse(fs.readFileSync(path.join(sessionDir, 'session.lock'), 'utf8')); } catch { return null; }
}

/** The lock, but only if the server it names actually answers. */
export async function liveLock(sessionDir) {
  const lock = readLock(sessionDir);
  if (!lock || !lock.url) return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 1500);
    const res = await fetch(lock.url + 'api/lock', { signal: ctl.signal });
    clearTimeout(t);
    if (res.ok) return lock;
  } catch { /* not live */ }
  return null;
}

/** Every `<slug>/session/` directory under `root`'s state folder, whether live or not. */
export function sessionDirs(root) {
  const out = [];
  const base = stateDir(root);
  let slugs;
  try { slugs = fs.readdirSync(base, { withFileTypes: true }); } catch { return out; }
  for (const d of slugs) {
    if (!d.isDirectory()) continue;
    const sessionDir = path.join(base, d.name, 'session');
    if (fs.existsSync(sessionDir)) out.push({ slug: d.name, sessionDir });
  }
  return out;
}

/** The refusal for a document whose session key already belongs to another document. */
export function keyTaken(target, otherPath) {
  return `session key ${target.slug} already belongs to ${otherPath}; ${target.analysis} cannot share its folder\nnext_step: rename ${target.analysis} so its file name differs, or stop the other session`;
}

/**
 * Resolve the session a command should talk to.
 *
 * With `docArg`, the session is the one belonging to that document. Without it,
 * the single live session under `root` is used; zero or several is an error the
 * caller reports, because guessing would talk to the wrong document.
 *
 * Returns `{ lock, sessionDir, slug }` or `{ error }`.
 */
export async function resolveSession(root, docArg, resolveTarget) {
  if (docArg) {
    const target = resolveTarget ? resolveTarget(root, docArg) : null;
    if (!target) return { error: { kind: 'usage', message: `cannot derive the slug from ${docArg}: the file name must start with rfp-NNNN-` } };
    const lock = await liveLock(target.sessionDir);
    if (!lock) {
      return { error: { kind: 'unreachable', message: `no running Tender Discovery Tool for ${docArg}\nnext_step: run \`sw-tender-discovery-tool start --doc ${docArg}\`` } };
    }
    if (lock.analysis && lock.analysis !== target.analysis) return { error: { kind: 'usage', message: keyTaken(target, lock.analysis) } };
    return { lock, sessionDir: target.sessionDir, slug: target.slug, target };
  }

  const found = [];
  for (const cand of sessionDirs(root)) {
    const lock = await liveLock(cand.sessionDir);
    if (lock) found.push({ ...cand, lock });
  }
  if (found.length === 1) return found[0];
  if (found.length === 0) {
    return { error: { kind: 'unreachable', message: 'no running Tender Discovery Tool session found\nnext_step: run `sw-tender-discovery-tool start --doc <path>`' } };
  }
  return {
    error: {
      kind: 'usage',
      message: `several sessions are running (${found.map(f => f.slug).join(', ')})\nnext_step: repeat the command with --doc <path>`,
    },
  };
}
