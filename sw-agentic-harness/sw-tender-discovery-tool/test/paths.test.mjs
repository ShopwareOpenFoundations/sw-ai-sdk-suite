// Path resolution: where the project root comes from.
//
// The root is the folder a command is started in, and it must hold the harness
// lock `.agents/sw-agentic-harness.lock`. Nothing walks up: a lock in a parent
// folder (a user-scope `~/.agents/` lock, say) never makes that parent a root,
// and a folder without the lock is refused. `--root` overrides all of it.
//
// The CLI and the agent driving it are separate processes with no guarantee
// their working directories match, so every integration test below runs the CLI
// from somewhere other than the project root and names the root explicitly.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { canonical, resolveRoot, display, outsideRoot, settle, RootError } from '../lib/paths.mjs';
import { canBind, run, field, HERE, markProject, state } from './helpers.mjs';

const FIXTURE = path.join(HERE, 'fixtures', 'rfp-0099-mini-analysis.md');
const SOURCE = path.join(HERE, 'fixtures', 'rfp-0099-mini.csv');
const ANALYSIS = 'specs/rfp-0099-mini-analysis.md';
const SLUG = 'rfp-0099-mini';

/** A project (it holds the harness lock) with a plugin folder below it, where a command may be run from. */
function gitHostRepo() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'tdt-paths-')));
  fs.mkdirSync(path.join(root, 'specs'), { recursive: true });
  markProject(root);
  fs.copyFileSync(FIXTURE, path.join(root, ANALYSIS));
  fs.copyFileSync(SOURCE, path.join(root, 'specs', `${SLUG}.csv`));
  const deep = path.join(root, 'custom', 'plugins', 'SwagExample', 'src');
  fs.mkdirSync(deep, { recursive: true });
  return { root, deep: fs.realpathSync(deep) };
}

async function teardown(root) {
  try { await run(['stop', '--doc', path.join(root, ANALYSIS)], root); } catch { /* already gone */ }
  const lock = state(root, SLUG, 'session', 'session.lock');
  for (let i = 0; i < 20 && fs.existsSync(lock); i++) await new Promise(r => setTimeout(r, 50));
  await new Promise(r => setTimeout(r, 250));
  try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* ignore */ }
}

// --- unit

test('canonical resolves a path that does not exist yet', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-canon-')));
  markProject(root);
  try {
    // `start` legitimately names an analysis that has not been written - the
    // first run on a client's workbook creates it - and that still has to
    // produce a stable session identity.
    const missing = canonical('specs/rfp-0099-mini-analysis.md', root);
    assert.equal(missing, path.join(root, 'specs', 'rfp-0099-mini-analysis.md'));
    assert.equal(canonical('specs/rfp-0099-mini-analysis.md', root), missing, 'must be stable across calls');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('canonical resolves symlinks, so two spellings of one file are one session', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-link-')));
  markProject(root);
  try {
    fs.mkdirSync(path.join(root, 'specs'));
    fs.writeFileSync(path.join(root, 'specs', 'real.md'), '# x\n');
    fs.symlinkSync(path.join(root, 'specs', 'real.md'), path.join(root, 'link.md'));
    assert.equal(canonical('link.md', root), canonical('specs/real.md', root));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolveRoot takes --root, else the current folder when it holds the lock, else refuses', () => {
  const { root, deep } = gitHostRepo();
  try {
    assert.equal(resolveRoot({ cwd: root }), root, 'the folder holding the lock is the root');
    assert.equal(resolveRoot({ rootFlag: deep, cwd: root }), deep, '--root wins outright');
    // Nothing walks up: a lock in a parent folder does not count.
    assert.throws(() => resolveRoot({ cwd: deep }), err => err instanceof RootError && /not a harness project folder/.test(err.message));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a user-scope lock never makes the home folder a root', () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-home-')));
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  try {
    fs.mkdirSync(path.join(home, '.agents'), { recursive: true });
    fs.writeFileSync(path.join(home, '.agents', 'sw-agentic-harness.lock'), JSON.stringify({ schema: 1, scope: 'user' }));
    process.env.HOME = home; process.env.USERPROFILE = home;
    assert.throws(() => resolveRoot({ cwd: home }), RootError, 'the home folder is refused');
    // A user-scope lock elsewhere is refused too, and an explicit --root still works.
    const other = path.join(home, 'work');
    fs.mkdirSync(path.join(other, '.agents'), { recursive: true });
    fs.writeFileSync(path.join(other, '.agents', 'sw-agentic-harness.lock'), JSON.stringify({ schema: 1, scope: 'user' }));
    assert.throws(() => resolveRoot({ cwd: other }), RootError);
    assert.equal(resolveRoot({ rootFlag: other, cwd: home }), other);
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('display is project-relative, and stays absolute for anything outside the root', () => {
  assert.equal(display('/a/b', '/a/b/specs/x.md'), 'specs/x.md');
  assert.equal(display('/a/b', '/elsewhere/x.md'), '/elsewhere/x.md');
});

test('outsideRoot refuses a document from another tree rather than opening a second session', () => {
  assert.equal(outsideRoot('/a/b', '/a/b/specs/x.md'), null);
  assert.match(outsideRoot('/a/b', '/other/specs/x.md'), /not inside the project root/);
});

test('settle canonicalises the anchor it is given, and resolves the root from the folder it runs in', () => {
  const { root, deep } = gitHostRepo();
  try {
    const doc = settle({ doc: ANALYSIS, rootFlag: '' }, { cwd: root });
    assert.equal(doc.doc, path.join(root, ANALYSIS));
    assert.equal(doc.root, root);

    // `import`/`export` anchor on the workbook, not on --doc.
    const src = settle({ source: `specs/${SLUG}.csv`, rootFlag: '' }, { cwd: root, anchorKey: 'source' });
    assert.equal(src.source, path.join(root, 'specs', `${SLUG}.csv`));
    assert.equal(src.root, root);

    // `emit --doc` is accepted and ignored by this CLI, so emit settles with no
    // anchor at all - nothing it was handed may be turned into a path.
    const emitish = settle({ doc: 'prd', rootFlag: '' }, { cwd: root, anchorKey: null });
    assert.equal(emitish.doc, 'prd', 'a non-path argument must never become a path');
    assert.equal(emitish.root, root);
    assert.throws(() => settle({ doc: 'prd', rootFlag: '' }, { cwd: deep, anchorKey: null }), RootError, 'no walk up from a subfolder');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// --- integration: the CLI run from a directory that is NOT the project root

test('a command run from a subdirectory with --root reaches the session; without it the command is refused', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root, deep } = gitHostRepo();
  try {
    const started = await run(['start', '--doc', ANALYSIS], root);
    assert.equal(started.code, 0, started.out + started.err);

    // The agent is several directories deep - where a Shopware plugin lives -
    // and names the document by its absolute path, the only spelling that
    // means the same thing from both processes.
    const abs = path.join(root, ANALYSIS);
    const fromDeep = await run(['status', '--doc', abs, '--root', root], deep);
    assert.equal(fromDeep.code, 0, fromDeep.out + fromDeep.err);
    assert.equal(field(fromDeep.out, 'running'), 'true', 'must find the session started at the root');

    // And with no document at all. `emit` finds the one live session by
    // scanning the state folder under the root.
    const noDoc = await run(['emit', 'progress', 'working', '--root', root], deep);
    assert.equal(noDoc.code, 0, noDoc.out + noDoc.err);

    // Without --root a subdirectory is not a root, whatever sits above it.
    const refused = await run(['status', '--doc', abs], deep);
    assert.equal(refused.code, 2, refused.out + refused.err);
    assert.match(refused.err, /not a harness project folder/);
    assert.ok(!fs.existsSync(path.join(deep, 'var')), 'nothing is written below the refused folder');

    // The session directory is the one at the root, not a second one created
    // under the subdirectory.
    assert.ok(fs.existsSync(state(root, SLUG, 'session')));
    assert.ok(!fs.existsSync(path.join(deep, 'specs')), 'no second session under the subdirectory');
  } finally {
    await teardown(root);
  }
});

test('a batch queued and polled from a subdirectory reaches the same session', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root, deep } = gitHostRepo();
  try {
    const started = await run(['start', '--doc', ANALYSIS], root);
    assert.equal(started.code, 0, started.out + started.err);
    await new Promise(r => setTimeout(r, 200));

    const abs = path.join(root, ANALYSIS);
    const queued = await run(['batch', '--kind', 'reestimate', '--doc', abs, '--root', root], deep);
    assert.equal(queued.code, 0, queued.out + queued.err);

    const got = await run(['poll', '--wait', '5', '--doc', abs, '--root', root], deep);
    assert.equal(got.code, 0, got.out + got.err);
    assert.equal(field(got.out, 'event'), 'batch');

    // The whole point: the batch file the agent is handed opens from the
    // agent's own cwd, without it knowing where the CLI ran.
    const batchFile = field(got.out, 'batch_file');
    assert.ok(fs.existsSync(path.resolve(deep, batchFile)), `the batch file must open from the subdirectory: ${batchFile}`);
  } finally {
    await teardown(root);
  }
});

test('start refuses a document from another tree instead of opening a session for it', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root } = gitHostRepo();
  const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-other-')));
  try {
    fs.mkdirSync(path.join(other, 'specs'));
    fs.copyFileSync(path.join(root, ANALYSIS), path.join(other, ANALYSIS));
    const r = await run(['start', '--doc', path.join(other, ANALYSIS), '--root', root], root);
    assert.equal(r.code, 2, r.out + r.err);
    assert.match(r.err, /not inside the project root/);
  } finally {
    fs.rmSync(other, { recursive: true, force: true });
    await teardown(root);
  }
});

test('a second document with an existing session key is refused, never given a shared folder', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root } = gitHostRepo();
  try {
    const twin = 'specs/other/rfp-0099-mini-analysis.md';
    fs.mkdirSync(path.join(root, 'specs', 'other'), { recursive: true });
    fs.copyFileSync(path.join(root, ANALYSIS), path.join(root, twin));
    assert.equal((await run(['start', '--doc', ANALYSIS], root)).code, 0);
    await new Promise(r => setTimeout(r, 300));

    const refused = await run(['start', '--doc', twin], root);
    assert.equal(refused.code, 2, refused.out + refused.err);
    assert.match(refused.err, new RegExp(`session key ${SLUG} already belongs to ${ANALYSIS.replace(/[.\\/]/g, '\\$&')}`));
    const polled = await run(['poll', '--wait', '1', '--doc', twin], root);
    assert.equal(polled.code, 2, 'the running session of the other document is not reachable through the twin');

    assert.equal(field((await run(['status', '--doc', ANALYSIS], root)).out, 'running'), 'true');
  } finally {
    await teardown(root);
  }
});

test('the tool writes its state under var/.sw-agentic-harness/ and nothing under specs/', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root } = gitHostRepo();
  try {
    assert.equal((await run(['start', '--doc', ANALYSIS], root)).code, 0);
    await new Promise(r => setTimeout(r, 300));
    assert.ok(fs.existsSync(state(root, SLUG, 'session', 'session.lock')));
    assert.deepEqual(fs.readdirSync(path.join(root, 'specs')).sort(), ['rfp-0099-mini-analysis.md', 'rfp-0099-mini.csv'], 'no generated file next to the documents');
  } finally {
    await teardown(root);
  }
});
