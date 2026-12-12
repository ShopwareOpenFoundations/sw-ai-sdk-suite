// Read-only: does the user-level Codex config trust this project?
// Codex skips project `.codex/` layers (config, hooks, rules) for an untrusted
// project. The entry lives in `$CODEX_HOME/config.toml` as
// `[projects."<absolute path>"]` + `trust_level = "trusted"`. Never written here.

import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const HEADER = /^\s*\[\s*projects\s*\.\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*\]\s*(?:#.*)?$/;
const TRUSTED = /^\s*trust_level\s*=\s*(?:"trusted"|'trusted')\s*(?:#.*)?$/;

function real(p) {
  try { return realpathSync(p); } catch { return resolve(p); }
}

function unescape(s) {
  try { return JSON.parse(`"${s}"`); } catch { return s; }
}

export function codexTrusts(root, env = process.env) {
  let text;
  try { text = readFileSync(join(env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml'), 'utf8'); } catch { return false; }
  const want = real(root);
  let inProject = false;
  for (const line of text.split(/\r?\n/)) {
    const m = HEADER.exec(line);
    if (m) { inProject = real(m[1] !== undefined ? unescape(m[1]) : m[2]) === want; continue; }
    if (/^\s*\[/.test(line)) { inProject = false; continue; }
    if (inProject && TRUSTED.test(line)) return true;
  }
  return false;
}
