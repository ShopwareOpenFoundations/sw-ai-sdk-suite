#!/usr/bin/env node
// ah-rewire — install the SW AI SDK units of this repository into a Shopware project.
//
//   discover  what the four unit folders at the repository root look like right now (read-only)
//   check     discover vs reference/wiring.json — one line per difference
//   apply     install every unit into --target through its own installer, rewrite the
//             installed copies to run the unit CLIs, point the KB MCP entries at the bundle
//   status    every unit against what is installed in --target
//
// The wiring file is the only thing this script knows about the units. When check
// reports a difference, the ah-rewire skill heals the wiring (or this script) —
// see ../reference/healing.md. Node >= 20, node: builtins only, no git calls.

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_WIRING = path.join(HERE, '..', 'reference', 'wiring.json');
const PKG_SCOPE = '@execuro-sw-ecosystem/';
const DEFAULT_TARGET = 'shopware-project';
const NPX_RE = /npx -y (@execuro-sw-ecosystem\/[a-z0-9-]+)@[\w.^~-]+/g;
const LOCK_HASH_RE = /^sha256:/;
const NON_BLOCKING = new Set(['kb-dist-stale', 'dangling-reference']);
const PATH_MODES = ['auto', 'relative', 'absolute'];

export const EXIT_OK = 0;
export const EXIT_DIFF = 1;
export const EXIT_FAIL = 2;

// ------------------------------------------------------------------ fs helpers

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const exists = (p) => { try { fs.statSync(p); return true; } catch { return false; } };
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const readJson = (p) => { const t = readText(p); if (t === null) return null; try { return JSON.parse(t); } catch { return null; } };
const posix = (p) => p.split(path.sep).join('/');

function listDirs(p) {
  try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch { return []; }
}
function listFiles(p) {
  try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name).sort(); } catch { return []; }
}
function walkFiles(dir) {
  const out = [];
  (function rec(d) {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) rec(p); else if (e.isFile()) out.push(p);
    }
  })(dir);
  return out.sort();
}
function newestMtime(dir) {
  let t = 0;
  for (const f of walkFiles(dir)) { const m = fs.statSync(f).mtimeMs; if (m > t) t = m; }
  return t;
}

// Expand the glob shapes the wiring uses. One starred segment, `<prefix>*<suffix>`,
// matches entries of the directory before it; what follows it is a fixed path
// under each match: nothing (the matched files), `/**` (every file below), or
// `/<sub>/**` and `/<sub>/<file>` (below or at that fixed sub-path).
function expandScope(root, pattern) {
  const parts = pattern.split('/');
  const star = parts.findIndex((p) => p.includes('*'));
  if (star < 0) { const p = path.join(root, pattern); return exists(p) ? [p] : []; }
  const dir = path.join(root, ...parts.slice(0, star));
  const [prefix, suffix] = parts[star].split('*');
  const rest = parts.slice(star + 1);
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const matched = entries.filter((e) => e.name.startsWith(prefix) && e.name.endsWith(suffix)).map((e) => path.join(dir, e.name));
  if (!rest.length) return matched.filter((p) => fs.statSync(p).isFile());
  if (rest.at(-1) === '**') return matched.flatMap((p) => walkFiles(path.join(p, ...rest.slice(0, -1))));
  return matched.map((p) => path.join(p, ...rest)).filter((p) => exists(p) && fs.statSync(p).isFile());
}


// ------------------------------------------------------------------ context

/** The SDK repository root: this script lives at <sdk>/.claude/skills/ah-rewire/scripts. */
export function defaultSdk() { return path.resolve(HERE, '..', '..', '..', '..'); }

/**
 * Where the units are (`sdk`), where they are installed (`root`, the target project) and how
 * installed copies name a unit CLI: `relative` (from the target) when the target sits inside
 * the SDK repository, `absolute` otherwise; `paths` forces either.
 */
export function makeCtx(target, { sdk = defaultSdk(), paths = 'auto' } = {}) {
  const root = path.resolve(target);
  const sdkRoot = path.resolve(sdk);
  const rel = path.relative(sdkRoot, root);
  const inside = rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  const relative = paths === 'relative' || (paths === 'auto' && inside);
  const abs = (u) => posix(path.join(sdkRoot, u.path));
  const rel_ = (u) => posix(path.relative(root, path.join(sdkRoot, u.path)));
  return { root, sdk: sdkRoot, mode: relative ? 'relative' : 'absolute', ref: relative ? rel_ : abs, refs: (u) => [rel_(u), abs(u)] };
}

// ------------------------------------------------------------------ discover

function binsOf(pkg) {
  const bin = pkg?.bin;
  const list = typeof bin === 'string' ? [bin] : Object.values(bin ?? {});
  return list.map((b) => String(b).replace(/^\.\//, ''));
}

function usageOf(dir, cli) {
  // A dist/ bundle is a server, not a CLI with a usage text — never start it.
  if (!cli || cli.startsWith('dist/') || !exists(path.join(dir, cli))) return null;
  const r = spawnSync(process.execPath, [cli, '--help'], { cwd: dir, encoding: 'utf8', timeout: 8000, input: '' });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`;
}

function npxPackages(files) {
  const set = new Set();
  for (const f of files) {
    const t = readText(f);
    if (t === null) continue;
    for (const m of t.matchAll(NPX_RE)) set.add(m[1]);
  }
  return [...set].sort();
}

/** `<unit folder>/<path>` mentions in the root files; each must resolve in the SDK repository. */
function referencesIn(sdk, wiring, files) {
  const folders = Object.values(wiring.units).map((u) => u.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!folders.length) return [];
  const re = new RegExp(`(?<![\\w.-])(?:${folders.join('|')})/[A-Za-z0-9_][A-Za-z0-9_./-]*`, 'g');
  const out = [];
  for (const f of files) {
    const t = readText(f);
    if (t === null) continue;
    const seen = new Set();
    for (const m of t.matchAll(re)) {
      const ref = m[0].replace(/[./]+$/, '');
      if (seen.has(ref)) continue;
      seen.add(ref);
      out.push({ file: posix(path.relative(sdk, f)), ref, exists: exists(path.join(sdk, ref)) });
    }
  }
  return out;
}

export function discover(ctx, wiring) {
  const units = {};
  for (const name of listDirs(ctx.sdk).filter((n) => n.startsWith('sw-'))) {
    const dir = path.join(ctx.sdk, name);
    const pkg = readJson(path.join(dir, 'package.json'));
    if (!pkg || !String(pkg.name ?? '').startsWith(PKG_SCOPE)) continue;
    const bins = binsOf(pkg);
    const cli = bins[0] ?? null;
    units[name] = {
      path: name,
      package: pkg.name,
      version: pkg.version ?? null,
      bins,
      skills: listDirs(path.join(dir, 'skills')).filter((s) => exists(path.join(dir, 'skills', s, 'SKILL.md'))),
      agents: listFiles(path.join(dir, 'agents')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)),
      usage: usageOf(dir, cli),
      distServer: exists(path.join(dir, 'dist', 'server.js')),
      distStale: exists(path.join(dir, 'dist', 'server.js')) && exists(path.join(dir, 'src')) && newestMtime(path.join(dir, 'src')) > fs.statSync(path.join(dir, 'dist', 'server.js')).mtimeMs,
      mcpServers: readJson(path.join(dir, 'project', 'config', 'mcp-servers.json'))?.servers ?? null,
      npx: npxPackages(walkFiles(path.join(dir, 'skills'))),
    };
  }
  const scopeFiles = (wiring.overrideScope ?? []).flatMap((p) => expandScope(ctx.root, p));
  const refFiles = (wiring.rootReferences ?? []).flatMap((p) => expandScope(ctx.sdk, p));
  return {
    sdk: ctx.sdk,
    root: ctx.root,
    units,
    installed: { npx: npxPackages(scopeFiles), files: scopeFiles.length },
    references: referencesIn(ctx.sdk, wiring, refFiles),
  };
}

// ------------------------------------------------------------------ check

export function check(ctx, wiring, disc = discover(ctx, wiring)) {
  const diffs = [];
  const add = (kind, unit, detail, extra = {}) => diffs.push({ kind, unit, detail, ...extra });
  const known = new Map(Object.entries(wiring.units).map(([id, u]) => [u.path, id]));

  for (const [id, w] of Object.entries(wiring.units)) {
    const o = disc.units[w.path];
    if (!o) { add('unit-missing', id, `${w.path}/ is not in the repository root — restore it from git (\`git status\`)`); continue; }
    if (o.package !== w.package) add('package-renamed', id, `package.json name is ${o.package}, wiring says ${w.package}`, { observed: o.package, expected: w.package });
    if (w.cli && !o.bins.includes(w.cli)) add('cli-moved', id, `package.json bin is ${o.bins.join(', ') || '(none)'}, wiring says ${w.cli}`, { observed: o.bins, expected: w.cli });
    if (w.install) {
      const verb = w.install.args[0];
      if (o.usage !== null && !o.usage.includes(verb)) add('install-command-gone', id, `the CLI's usage no longer lists \`${verb}\``, { expected: verb });
    }
    if (w.skills) {
      const same = w.skills.length === o.skills.length && w.skills.every((s) => o.skills.includes(s));
      if (!same) add('skill-set-changed', id, `skills/ holds ${o.skills.join(', ') || '(none)'}, wiring says ${w.skills.join(', ')}`, { observed: o.skills, expected: w.skills });
    }
    if (w.mcp) {
      const harness = Object.values(wiring.units).find((u) => u.mcpServers);
      const servers = harness ? disc.units[harness.path]?.mcpServers : null;
      const server = servers?.find((s) => String(s.package ?? '').startsWith(`${w.package}@`));
      if (!server) add('mcp-server-changed', id, `${harness?.path ?? 'the harness'} ${harness?.mcpServers ?? ''} has no server for ${w.package}`);
      else if (server.name !== w.mcp.name || server.projectWikiFlag !== w.mcp.args[0] || server.projectWikiDefault !== w.mcp.args[1]) {
        add('mcp-server-changed', id, `the harness registers ${server.name} ${server.projectWikiFlag ?? ''} ${server.projectWikiDefault ?? ''}, wiring says ${w.mcp.name} ${w.mcp.args.join(' ')}`,
          { observed: { name: server.name, args: [server.projectWikiFlag, server.projectWikiDefault] }, expected: w.mcp });
      }
      if (o.distStale) add('kb-dist-stale', id, `${w.path}/${w.src ?? 'src'} is newer than ${w.cli} — run \`${w.buildHint ?? 'npm run build'}\` in ${w.path}/`);
    }
  }
  for (const rel of Object.keys(disc.units)) {
    if (!known.has(rel)) add('unit-unknown', null, `${rel}/ is a unit folder with no wiring entry (${disc.units[rel].package ?? 'unnamed'})`, { observed: rel });
  }
  const providers = new Set(Object.values(wiring.units).map((u) => u.package));
  const mentioned = new Set([...disc.installed.npx, ...Object.values(disc.units).flatMap((u) => u.npx)]);
  for (const pkg of [...mentioned].sort()) {
    if (!providers.has(pkg)) add('override-unmapped', null, `${pkg} is invoked with npx but no wiring unit provides it`, { observed: pkg });
  }
  for (const r of disc.references) {
    if (!r.exists) add('dangling-reference', null, `${r.file} mentions ${r.ref}, which does not exist`, { file: r.file, observed: r.ref });
  }
  return diffs;
}

// ------------------------------------------------------------------ overrides

/** Every `npx -y <package>@<version>` → `node <path>/<cli>` for the units that have a CLI. */
export function rewrite(text, wiring, ctx) {
  let out = text;
  for (const u of Object.values(wiring.units)) {
    if (!u.cli) continue;
    const re = new RegExp(`npx -y ${u.package.replace(/[/@.-]/g, '\\$&')}@[\\w.^~-]+`, 'g');
    out = out.replace(re, () => `node ${ctx.ref(u)}/${u.cli}`);
  }
  return out;
}

/** The override note goes once under the first `# ` heading of a SKILL.md. */
export function withNote(text, note) {
  if (!note || text.includes(note)) return text;
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.startsWith('# '));
  if (i < 0) return text;
  lines.splice(i + 1, 0, '', note);
  return lines.join('\n');
}

function expected(text, file, wiring, ctx) {
  const t = rewrite(text, wiring, ctx);
  return t !== text && path.basename(file) === 'SKILL.md' ? withNote(t, wiring.overrideNote) : t;
}

/** Already rewritten by this skill — in either path form, so switching `--paths` heals instead of drifting. */
function isOverridden(text, wiring, ctx) {
  if (wiring.overrideNote && text.includes(wiring.overrideNote)) return true;
  return Object.values(wiring.units).some((u) => u.cli && ctx.refs(u).some((p) => text.includes(`node ${p}/${u.cli}`)));
}

function detectIndent(text) {
  const m = text.match(/^( +)"/m);
  return m ? m[1] : '  ';
}

/**
 * Claude Code entry: machine-independent. sh expands $CLAUDE_PROJECT_DIR at runtime (no braces — Claude
 * Code would expand those itself); the bundle path is relative to the project when the target sits in the
 * SDK repository, absolute otherwise.
 */
function kbEntry(w, ctx) {
  return { type: 'stdio', command: 'sh', args: ['-c', `cd "$CLAUDE_PROJECT_DIR" 2>/dev/null; exec node "${ctx.ref(w)}/${w.cli}" ${w.mcp.args[0]} ${w.mcp.args[1]}`] };
}

/** Other hosts start servers from a cwd this skill does not control: absolute bundle and wiki paths. */
function kbAbsolute(w, ctx) {
  return { bundle: posix(path.join(ctx.sdk, w.path, w.cli)), wiki: posix(path.join(ctx.root, w.mcp.args[1])) };
}

function kbJsonEntry(w, ctx) {
  const a = kbAbsolute(w, ctx);
  return { type: 'stdio', command: 'node', args: [a.bundle, w.mcp.args[0], a.wiki] };
}

/** Point the KB table of a Codex config.toml at the bundle; null when the section is not there. */
export function kbToml(text, w, ctx) {
  const a = kbAbsolute(w, ctx);
  const re = new RegExp(`(\\[mcp_servers\\.${w.mcp.name}\\]\\n)command = [^\\n]*\\nargs = [^\\n]*`);
  if (!re.test(text)) return null;
  return text.replace(re, (_m, head) => `${head}command = "node"\nargs = [${JSON.stringify(a.bundle)}, ${JSON.stringify(w.mcp.args[0])}, ${JSON.stringify(a.wiki)}]`);
}

// ------------------------------------------------------------------ orphans

const targetsOf = (u) => u.targets ?? [];

function scopeFiles(ctx, wiring) {
  return (wiring.overrideScope ?? []).flatMap((p) => expandScope(ctx.root, p));
}

function installTargetDir(u) {
  return u.install?.kind === 'install-skill' ? u.install.args[u.install.args.indexOf('--target') + 1] : null;
}

/** Every installed path the current units account for. */
function expectedTargets(ctx, wiring) {
  const set = new Set();
  for (const u of Object.values(wiring.units)) {
    for (const { from, to } of targetsOf(u)) {
      const srcRoot = path.join(ctx.sdk, u.path, from);
      for (const f of walkFiles(srcRoot)) set.add(posix(path.join(to, path.relative(srcRoot, f))));
    }
    const targetDir = installTargetDir(u);
    if (targetDir) for (const s of u.skills ?? []) set.add(posix(path.join(targetDir, s, 'SKILL.md')));
  }
  return set;
}

/** Directories that hold installed files and must survive pruning, with every parent. */
function stopDirs(wiring) {
  const stops = new Set(['.']);
  const addAll = (d) => { const parts = d.split('/'); for (let i = 1; i <= parts.length; i++) stops.add(parts.slice(0, i).join('/')); };
  for (const u of Object.values(wiring.units)) {
    for (const { to } of targetsOf(u)) addAll(to);
    const t = installTargetDir(u);
    if (t) addAll(t);
  }
  return stops;
}

/** Stale KB registrations in .mcp.json: any server but the wired one that points at a unit folder or the KB package. */
function staleMcpServers(doc, wiring) {
  const kb = Object.values(wiring.units).find((u) => u.mcp);
  if (!kb || !doc?.mcpServers) return [];
  return Object.entries(doc.mcpServers)
    .filter(([name, s]) => name !== kb.mcp.name && s && typeof s === 'object')
    .filter(([, s]) => [s.command, ...(s.args ?? [])].some((a) => typeof a === 'string' && (a.includes(`${kb.path}/`) || a.includes(`${kb.package}@`))))
    .map(([name]) => name);
}

/**
 * Files in the installed tree that no unit ships any more. `pruned` is what this skill or the
 * installer wrote (lock-recorded or overridden) and may go; `strays` nobody can account for and
 * go only with --force.
 */
export function scanOrphans(ctx, wiring, lock = null) {
  const exp = expectedTargets(ctx, wiring);
  const pruned = [];
  const strays = [];
  for (const file of scopeFiles(ctx, wiring)) {
    const rel = posix(path.relative(ctx.root, file));
    if (exp.has(rel)) continue;
    const ours = Boolean(lock?.files?.[rel]) || isOverridden(readText(file) ?? '', wiring, ctx);
    (ours ? pruned : strays).push(rel);
  }
  const mcp = staleMcpServers(readJson(path.join(ctx.root, '.mcp.json')), wiring).sort();
  return { expected: exp, pruned: pruned.sort(), strays: strays.sort(), mcp };
}

/** Remove now-empty directories upward from `rel`, never a stop dir or above. */
function pruneEmptyDirs(root, rel, stops) {
  let dir = path.posix.dirname(rel);
  while (dir && dir !== '.' && !stops.has(dir)) {
    const abs = path.join(root, dir);
    let entries;
    try { entries = fs.readdirSync(abs); } catch { return; }
    if (entries.length) return;
    fs.rmdirSync(abs);
    dir = path.posix.dirname(dir);
  }
}

/** Drop lock entries for what was pruned or no longer exists; keep everything else verbatim. */
function tidyLock(root, lockRel, { removed, expected: exp, mcpRemoved }) {
  const abs = path.join(root, lockRel);
  const text = readText(abs);
  if (text === null) return false;
  let lock;
  try { lock = JSON.parse(text); } catch { return false; }
  let changed = false;
  for (const rel of Object.keys(lock.files ?? {})) {
    if (removed.has(rel) || (!exp.has(rel) && !exists(path.join(root, rel)))) { delete lock.files[rel]; changed = true; }
  }
  if (Array.isArray(lock.dirs)) {
    const keep = lock.dirs.filter((d) => exists(path.join(root, d)));
    if (keep.length !== lock.dirs.length) { lock.dirs = keep; changed = true; }
  }
  if (Array.isArray(lock.json_pointers) && mcpRemoved.length) {
    const keep = lock.json_pointers.filter((p) => !(p.file === '.mcp.json' && mcpRemoved.some((n) => p.pointer === `/mcpServers/${n}`)));
    if (keep.length !== lock.json_pointers.length) { lock.json_pointers = keep; changed = true; }
  }
  if (changed) fs.writeFileSync(abs, `${JSON.stringify(lock, null, 2)}\n`);
  return changed;
}

// ------------------------------------------------------------------ apply

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', input: '' });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function parseLines(text) {
  const o = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+): (.*)$/);
    if (m && !(m[1] in o)) o[m[1]] = m[2];
  }
  return o;
}

/** Point every host's KB registration at the unit bundle; returns the files changed. */
function wireKb(ctx, wiring, kb, result) {
  for (const f of kb.mcp.files ?? []) {
    const abs = path.join(ctx.root, f.file);
    const text = readText(abs);
    const label = `${f.file}#${kb.mcp.name}`;
    if (f.form === 'toml') {
      if (text === null) continue;
      const next = kbToml(text, kb, ctx);
      if (next === null) { result.notes.push(`${f.file} has no [mcp_servers.${kb.mcp.name}] table to point at the bundle`); continue; }
      if (next !== text) { fs.writeFileSync(abs, next); result.overridden.push(label); }
      continue;
    }
    if (f.form === 'absolute' && text === null) continue;
    let doc;
    try { doc = JSON.parse(text ?? '{}'); } catch { doc = null; }
    if (!doc || typeof doc !== 'object') {
      result.ok = false;
      result.errors.push(`${f.file} is not valid JSON — fix it by hand, then re-run apply`);
      continue;
    }
    const entry = f.form === 'claude' ? kbEntry(kb, ctx) : kbJsonEntry(kb, ctx);
    doc[f.key] = doc[f.key] ?? {};
    let changed = false;
    if (f.form === 'claude') for (const name of staleMcpServers(doc, wiring)) { delete doc[f.key][name]; changed = true; }
    if (JSON.stringify(doc[f.key][kb.mcp.name]) !== JSON.stringify(entry)) {
      doc[f.key][kb.mcp.name] = entry;
      result.overridden.push(label);
      changed = true;
    }
    if (changed) fs.writeFileSync(abs, `${JSON.stringify(doc, null, detectIndent(text ?? ''))}\n`);
  }
}

export function apply(ctx, wiring, { force = false, dryRun = false } = {}) {
  const { root, sdk } = ctx;
  const result = { ok: true, dryRun, target: root, paths: ctx.mode, units: {}, cleared: [], inSync: [], drift: [], pruned: [], strays: [], overridden: [], notes: [], errors: [] };
  const diffs = check(ctx, wiring);
  const blocking = diffs.filter((d) => !NON_BLOCKING.has(d.kind));
  result.notes.push(...diffs.filter((d) => NON_BLOCKING.has(d.kind)).map((d) => d.detail));
  if (blocking.length) {
    result.ok = false;
    result.errors.push(...blocking.map((d) => `${d.kind}: ${d.detail}`));
    result.next_step = 'run `check`, heal the wiring per reference/healing.md, then re-run apply';
    return { code: EXIT_DIFF, result };
  }

  // 1. Clear what is provably ours so the installers recreate it and record the
  //    right hash: an overridden copy, or a copy that already equals the unit
  //    source but whose lock hash is stale (refreshed by hand). Real edits block.
  const toDelete = [];
  const harness = Object.values(wiring.units).find((u) => u.install?.kind === 'harness-apply');
  const lock = harness ? readJson(path.join(root, harness.lock)) : null;
  if (harness) {
    for (const { from, to } of targetsOf(harness)) {
      const srcRoot = path.join(sdk, harness.path, from);
      for (const f of walkFiles(srcRoot)) {
        const rel = posix(path.join(to, path.relative(srcRoot, f)));
        const cur = readText(path.join(root, rel));
        if (cur === null) continue;
        const entry = lock?.files?.[rel];
        if (entry?.hash && sha256(cur) === entry.hash.replace(LOCK_HASH_RE, '')) continue;
        const src = readText(f);
        if (cur === expected(src, rel, wiring, ctx) && cur !== src) { result.inSync.push(rel); continue; }
        if (cur === src || isOverridden(cur, wiring, ctx)) toDelete.push(rel); else result.drift.push(rel);
      }
    }
  }
  for (const [, u] of Object.entries(wiring.units)) {
    if (u.install?.kind !== 'install-skill') continue;
    const targetDir = installTargetDir(u);
    for (const skill of u.skills ?? []) {
      const rel = posix(path.join(targetDir, skill, 'SKILL.md'));
      const cur = readText(path.join(root, rel));
      const src = readText(path.join(sdk, u.path, 'skills', skill, 'SKILL.md'));
      if (cur === null || cur === src) continue;
      if (cur === expected(src, rel, wiring, ctx)) { result.inSync.push(rel); continue; }
      if (isOverridden(cur, wiring, ctx)) toDelete.push(rel); else result.drift.push(rel);
    }
  }
  // What no unit ships any more: ours goes, unknown origin needs --force.
  const orphans = scanOrphans(ctx, wiring, lock);
  result.pruned = [...orphans.pruned, ...orphans.mcp.map((n) => `.mcp.json#${n}`)];
  result.strays = orphans.strays;
  if ((result.drift.length || result.strays.length) && !force) {
    result.ok = false;
    if (result.drift.length) result.errors.push(`${result.drift.length} installed file(s) were edited by hand — port the edit into the unit, or re-run with --force to discard it`);
    if (result.strays.length) result.errors.push(`${result.strays.length} file(s) under the installed sw-* tree are shipped by no unit and were not installed by this skill — re-run with --force to delete them`);
    result.next_step = 'port the listed edits into their unit folder, or re-run apply --force';
    return { code: EXIT_DIFF, result };
  }
  if (force) toDelete.push(...result.drift);
  result.cleared = toDelete;
  const removed = new Set([...orphans.pruned, ...(force ? orphans.strays : [])]);
  if (dryRun) {
    result.next_step = 'dry run — nothing written; re-run without --dry-run';
    return { code: EXIT_OK, result };
  }
  for (const rel of toDelete) fs.rmSync(path.join(root, rel), { force: true });
  const stops = stopDirs(wiring);
  for (const rel of removed) {
    fs.rmSync(path.join(root, rel), { force: true });
    pruneEmptyDirs(root, rel, stops);
  }
  // The installer keeps its lock under var/ when the project has one; a Shopware project always does.
  fs.mkdirSync(path.join(root, 'var'), { recursive: true });

  // 2. Install every unit through its own installer.
  const kb = Object.values(wiring.units).find((u) => u.mcp);
  const kbFiles = new Set((kb?.mcp.files ?? []).map((f) => f.file));
  for (const [id, u] of Object.entries(wiring.units)) {
    const version = readJson(path.join(sdk, u.path, 'package.json'))?.version ?? null;
    const unit = { version, result: 'unchanged', detail: {} };
    result.units[id] = unit;
    if (!u.install) continue;
    const cli = path.join(sdk, u.path, u.cli);
    if (u.install.kind === 'harness-apply') {
      const r = run(process.execPath, [cli, ...u.install.args, '--root', root, '--json'], root);
      let body = null;
      try { body = JSON.parse(r.stdout); } catch { /* not JSON */ }
      if (!body || r.status !== 0 || body.ok === false) {
        result.ok = false;
        result.errors.push(`${id}: apply failed (exit ${r.status}) ${body?.error ?? r.stderr.trim().split('\n').pop() ?? ''}`.trim());
        unit.result = 'failed';
        continue;
      }
      // The installer reports our own overrides (in-sync files, the KB entries) as
      // drift; count those as overridden and keep only foreign drift as a note.
      let own = 0;
      for (const d of (body.actions ?? []).filter((a) => a.state === 'drift' || a.state === 'conflict')) {
        const ours = result.inSync.includes(d.target)
          || (kbFiles.has(d.target) && kb && (!d.pointer || String(d.pointer).endsWith(`/${kb.mcp.name}`)))
          || isOverridden(readText(path.join(root, d.target)) ?? '', wiring, ctx);
        if (ours) own += 1; else result.notes.push(`${id}: ${d.target} — ${d.state}: ${d.reason ?? ''}`);
      }
      const summary = { ...(body.summary ?? {}) };
      summary.drift = Math.max(0, (summary.drift ?? 0) - own);
      unit.detail = { ...summary, overridden: own };
      unit.result = summariseHarness(summary) + (own ? ` / overridden ${own}` : '');
    } else if (u.install.kind === 'install-skill') {
      const targetDir = installTargetDir(u);
      const rels = (u.skills ?? []).map((skill) => posix(path.join(targetDir, skill, 'SKILL.md')));
      if (rels.length && rels.every((rel) => result.inSync.includes(rel))) {
        unit.result = `unchanged / overridden ${rels.length}`;
        unit.detail = { overridden: rels.length };
        continue;
      }
      const r = run(process.execPath, [cli, ...u.install.args, '--root', root], root);
      const lines = parseLines(r.stdout);
      if (r.status !== 0) {
        result.ok = false;
        result.errors.push(`${id}: install-skill failed (exit ${r.status}) ${r.stderr.trim().split('\n').pop() ?? ''}`.trim());
        unit.result = 'failed';
        continue;
      }
      if (/different copy/i.test(lines.next_step ?? '')) {
        result.ok = false;
        result.errors.push(`${id}: ${lines.skill ?? 'the skill'} is a different copy — port the edit or re-run with --force`);
        unit.result = 'drift';
        continue;
      }
      unit.result = lines.changed === 'true' ? 'installed' : 'unchanged';
      unit.detail = { skill: lines.skill ?? null };
    }
  }

  // 3. Rewrite the installed copies so they run the units.
  for (const file of scopeFiles(ctx, wiring)) {
    const cur = readText(file);
    if (cur === null) continue;
    const next = expected(cur, file, wiring, ctx);
    if (next !== cur) {
      fs.writeFileSync(file, next);
      result.overridden.push(posix(path.relative(root, file)));
    }
  }

  // 4. Point every host's KB entry at the unit bundle.
  if (kb) wireKb(ctx, wiring, kb, result);

  // 5. A lock that describes only what exists.
  if (harness && tidyLock(root, harness.lock, { removed, expected: orphans.expected, mcpRemoved: orphans.mcp })) {
    result.notes.push(`${harness.lock}: dropped the entries of pruned files`);
  }

  result.next_step = result.ok
    ? 'restart the coding agent sessions (Claude Code, Codex, Cursor, Copilot) so the refreshed skills, agents and MCP entries are picked up'
    : 'fix the errors above, then re-run apply';
  return { code: result.ok ? EXIT_OK : EXIT_FAIL, result };
}

function summariseHarness(s) {
  const parts = [];
  if (s.created) parts.push(`installed ${s.created}`);
  if (s.updated) parts.push(`updated ${s.updated}`);
  if (s.unchanged) parts.push(`unchanged ${s.unchanged}`);
  if (s.drift) parts.push(`drift ${s.drift}`);
  if (s.conflict) parts.push(`conflict ${s.conflict}`);
  if (s.failed) parts.push(`failed ${s.failed}`);
  return parts.join(' / ') || 'unchanged';
}

// ------------------------------------------------------------------ status

export function status(ctx, wiring) {
  const disc = discover(ctx, wiring);
  const rows = {};
  for (const [id, u] of Object.entries(wiring.units)) {
    const o = disc.units[u.path];
    const row = { version: o?.version ?? null, unit: o ? 'present' : 'missing', installed: 'not installed', overrides: 0 };
    rows[id] = row;
    if (!o) continue;
    if (u.install?.kind === 'harness-apply') {
      const lock = readJson(path.join(ctx.root, u.lock));
      const files = Object.keys(lock?.files ?? {});
      if (!lock || !files.length) continue;
      let stale = 0, missing = 0;
      for (const rel of files) {
        const src = lock.files[rel]?.source ? readText(path.join(ctx.sdk, u.path, lock.files[rel].source)) : null;
        const cur = readText(path.join(ctx.root, rel));
        if (cur === null) { missing += 1; continue; }
        if (isOverridden(cur, wiring, ctx)) row.overrides += 1;
        if (!(src !== null && cur === expected(src, rel, wiring, ctx))) stale += 1;
      }
      row.installed = stale || missing ? `${stale} stale, ${missing} missing of ${files.length} files` : `in sync (${files.length} files)`;
    } else if (u.install?.kind === 'install-skill') {
      const targetDir = installTargetDir(u);
      const states = (u.skills ?? []).map((skill) => {
        const rel = path.join(targetDir, skill, 'SKILL.md');
        const cur = readText(path.join(ctx.root, rel));
        const src = readText(path.join(ctx.sdk, u.path, 'skills', skill, 'SKILL.md'));
        if (cur === null) return 'not installed';
        if (isOverridden(cur, wiring, ctx)) row.overrides += 1;
        return src !== null && cur === expected(src, rel, wiring, ctx) ? 'in sync' : 'stale';
      });
      row.installed = states.every((s) => s === 'in sync') ? `in sync (v${o.version})` : states.join(', ');
    } else if (u.mcp) {
      const entry = readJson(path.join(ctx.root, '.mcp.json'))?.mcpServers?.[u.mcp.name];
      if (!entry) row.installed = 'not registered';
      else if (JSON.stringify(entry) === JSON.stringify(kbEntry(u, ctx))) { row.installed = `in sync (${u.cli})`; row.overrides = 1; }
      else row.installed = `registered as ${entry.command} ${(entry.args ?? []).join(' ')}`.slice(0, 80);
    }
  }
  const harness = Object.values(wiring.units).find((u) => u.lock);
  const { pruned, strays, mcp } = scanOrphans(ctx, wiring, harness ? readJson(path.join(ctx.root, harness.lock)) : null);
  const orphans = { pruned: [...pruned, ...mcp.map((n) => `.mcp.json#${n}`)], strays };
  return { target: ctx.root, paths: ctx.mode, units: rows, orphans, next_step: 'run `apply` to bring the installed copies to the unit state' };
}

// ------------------------------------------------------------------ rendering

function table(headers, rows) {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length)));
  const line = (cells) => `| ${cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join(' | ')} |`;
  return [line(headers), `|${widths.map((w) => '-'.repeat(w + 2)).join('|')}|`, ...rows.map(line)].join('\n');
}

function renderStatus(s) {
  const rows = Object.entries(s.units).map(([id, r]) => [id, r.version ? `v${r.version}` : r.unit, r.installed, r.overrides]);
  const lines = [`target: ${s.target} (unit paths ${s.paths})`, table(['unit', 'version', 'installed', 'overrides'], rows)];
  const o = s.orphans ?? { pruned: [], strays: [] };
  if (!o.pruned.length && !o.strays.length) lines.push('installed tree: clean — nothing beyond what the units ship');
  if (o.pruned.length) lines.push(`${o.pruned.length} leftover(s) no unit ships any more (apply removes them): ${o.pruned.join(', ')}`);
  if (o.strays.length) lines.push(`${o.strays.length} stray file(s) of unknown origin (apply --force removes them): ${o.strays.join(', ')}`);
  return `${lines.join('\n')}\n`;
}

function renderApply(r) {
  const rows = Object.entries(r.units).map(([id, u]) => [id, u.version ? `v${u.version}` : '-', u.result]);
  const lines = [`target: ${r.target} (unit paths ${r.paths})`];
  if (r.dryRun) lines.push('dry run — nothing written');
  if (rows.length) lines.push(table(['unit', 'version', 'result'], rows));
  if (r.cleared.length) lines.push(`${r.dryRun ? 'would clear' : 'cleared'} ${r.cleared.length} previously overridden file(s) so the installers recreate them`);
  if (r.pruned.length) lines.push(`${r.dryRun ? 'would prune' : 'pruned'} ${r.pruned.length} leftover(s) the units no longer ship: ${r.pruned.join(', ')}`);
  if (r.overridden.length) lines.push(`overridden ${r.overridden.length} installed file(s) to run the units: ${r.overridden.join(', ')}`);
  for (const n of r.notes) lines.push(`note: ${n}`);
  for (const d of r.drift) lines.push(`drift: ${d}`);
  for (const s of r.strays) lines.push(r.ok && !r.dryRun ? `deleted stray (--force): ${s}` : `stray: ${s} — shipped by no unit and not installed by this skill`);
  for (const e of r.errors) lines.push(`error: ${e}`);
  lines.push(`next_step: ${r.next_step}`);
  return `${lines.join('\n')}\n`;
}

function renderCheck(diffs) {
  if (!diffs.length) return 'wiring matches the units — no differences\n';
  return `${diffs.map((d) => `${d.kind}${d.unit ? ` [${d.unit}]` : ''}: ${d.detail}`).join('\n')}\n${diffs.length} difference(s) — see reference/healing.md\n`;
}

// ------------------------------------------------------------------ main

const USAGE = `usage: rewire.mjs <discover|check|apply|status> [--target <folder>] [--paths auto|relative|absolute] [--sdk <repo root>] [--wiring <file>] [--json] [--force] [--dry-run]
  --target  the Shopware project to install into; default <repo root>/${DEFAULT_TARGET}`;

export function parseArgs(argv) {
  const o = { mode: argv[0] ?? null, target: '', sdk: '', paths: 'auto', wiring: DEFAULT_WIRING, json: false, force: false, dryRun: false };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target') o.target = argv[++i] ?? '';
    else if (a === '--sdk') o.sdk = argv[++i] ?? '';
    else if (a === '--paths') o.paths = argv[++i] ?? '';
    else if (a === '--wiring') o.wiring = argv[++i] ?? DEFAULT_WIRING;
    else if (a === '--json') o.json = true;
    else if (a === '--force') o.force = true;
    else if (a === '--dry-run') o.dryRun = true;
    else throw new Error(`unknown flag ${a}\n${USAGE}`);
  }
  if (!PATH_MODES.includes(o.paths)) throw new Error(`--paths takes ${PATH_MODES.join(', ')}\n${USAGE}`);
  return o;
}

export function main(argv, { cwd = process.cwd(), write = (t) => process.stdout.write(t) } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { write(`${e.message}\n`); return EXIT_FAIL; }
  if (!['discover', 'check', 'apply', 'status'].includes(o.mode)) { write(`${USAGE}\n`); return EXIT_FAIL; }
  const sdk = o.sdk ? path.resolve(cwd, o.sdk) : defaultSdk();
  const target = o.target ? path.resolve(cwd, o.target) : path.join(sdk, DEFAULT_TARGET);
  if (!exists(target) || !fs.statSync(target).isDirectory()) { write(`target folder does not exist: ${target} — create the project first (scripts/init-shopware-project.sh) or pass --target <folder>\n`); return EXIT_FAIL; }
  const wiring = readJson(o.wiring);
  if (!wiring?.units) { write(`wiring file unreadable: ${o.wiring}\n`); return EXIT_FAIL; }
  const ctx = makeCtx(target, { sdk, paths: o.paths });
  const emit = (obj, text) => write(o.json ? `${JSON.stringify(obj, null, 2)}\n` : text);

  if (o.mode === 'discover') {
    const d = discover(ctx, wiring);
    emit(d, `${JSON.stringify(d, null, 2)}\n`);
    return EXIT_OK;
  }
  if (o.mode === 'check') {
    const diffs = check(ctx, wiring, discover(ctx, wiring));
    emit({ sdk: ctx.sdk, target: ctx.root, differences: diffs, blocking: diffs.filter((d) => !NON_BLOCKING.has(d.kind)).length }, renderCheck(diffs));
    return diffs.length ? EXIT_DIFF : EXIT_OK;
  }
  if (o.mode === 'apply') {
    const { code, result } = apply(ctx, wiring, { force: o.force, dryRun: o.dryRun });
    emit(result, renderApply(result));
    return code;
  }
  const s = status(ctx, wiring);
  emit(s, renderStatus(s));
  return EXIT_OK;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
