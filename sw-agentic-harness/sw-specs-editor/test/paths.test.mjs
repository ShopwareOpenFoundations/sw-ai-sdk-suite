// Path resolution: where the project root comes from, and which form of a path
// goes to the agent versus to a human.
//
// The root is the folder a command is started in, and it must hold the harness
// lock `.agents/sw-agentic-harness.lock`. Nothing walks up: a lock in a parent
// folder (a user-scope `~/.agents/` lock, say) never makes that parent a root,
// and a folder without the lock is refused. `--root` overrides all of it.
//
// The CLI and the agent that drives it are separate processes with no guarantee
// their working directories match, so every integration test below runs the CLI
// from somewhere other than the project root and names the root explicitly.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { canonical, resolveRoot, display, outsideRoot, settle, RootError } from '../lib/paths.mjs';
import { canBind, run, field, hostRepo, teardown, sleep } from './helpers.mjs';

const DOC = 'specs/0099-mini.md';

/** A project (it holds the harness lock) with a plugin folder below it, where a command may be run from. */
function gitHostRepo() {
  const root = hostRepo();
  const deep = path.join(root, 'custom', 'plugins', 'SwagExample', 'src');
  fs.mkdirSync(deep, { recursive: true });
  return { root: fs.realpathSync(root), deep: fs.realpathSync(deep) };
}

// --- unit

test('canonical resolves a path that does not exist yet', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'se-canon-')));
  try {
    // The spec half of a pair legitimately has no file until the user creates
    // it, and it still has to produce a stable session identity.
    const missing = canonical('specs/0099-mini-spec.md', root);
    assert.equal(missing, path.join(root, 'specs', '0099-mini-spec.md'));
    assert.equal(canonical('specs/0099-mini-spec.md', root), missing, 'must be stable across calls');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('canonical resolves symlinks, so two spellings of one file are one session', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'se-link-')));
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
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'se-home-')));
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

test('settle canonicalises `--doc` in every command, emit included', () => {
  // `emit --doc` used to name a side of the PRD/spec pair, and settle had to
  // leave it alone. A session edits one document and a feature has two live
  // sessions, so the flag is the document path everywhere, and it identifies
  // which session to talk to. (`emit` strips a legacy `prd`/`spec` literal
  // before it gets here - see test/emit.test.mjs.)
  const { root } = gitHostRepo();
  try {
    const pathish = settle({ doc: 'specs/0099-mini.md', rootFlag: '' }, { cwd: root });
    assert.equal(pathish.doc, path.join(root, 'specs', '0099-mini.md'));
    assert.equal(pathish.root, root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// --- integration: the CLI run from a directory that is NOT the project root

test('a command run from a subdirectory with --root reaches the session; without it the command is refused', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root, deep } = gitHostRepo();
  try {
    const started = await run(['start', '--doc', DOC], root);
    assert.equal(started.code, 0, started.out + started.err);

    // The agent is several directories deep - where a Shopware plugin lives -
    // and names the document by its absolute path, the only spelling that
    // means the same thing from both processes.
    const abs = path.join(root, DOC);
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
    assert.ok(fs.existsSync(path.join(root, 'var', '.sw-agentic-harness', 'sw-specs-editor', '0099-mini-prd')));
    assert.ok(!fs.existsSync(path.join(deep, 'specs')), 'no second session under the subdirectory');
  } finally {
    await teardown(root);
  }
});

test('a batch polled from a subdirectory carries paths that open from there', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root, deep } = gitHostRepo();
  try {
    const started = await run(['start', '--doc', DOC], root);
    assert.equal(started.code, 0, started.out + started.err);
    await sleep(200);

    const body = JSON.stringify({ notes: [{ kind: 'free', file: DOC, text: 'tighten FR-1' }] });
    const queued = await run(['batch', '--kind', 'notes', '--doc', path.join(root, DOC), '--root', root, '-'], deep, body);
    assert.equal(queued.code, 0, queued.out + queued.err);

    const got = await run(['poll', '--wait', '5', '--doc', path.join(root, DOC), '--root', root], deep);
    assert.equal(got.code, 0, got.out + got.err);
    assert.equal(field(got.out, 'event'), 'batch');

    // The whole point: every path the agent is handed opens from the agent's
    // own cwd, without it knowing where the CLI ran.
    const batchFile = field(got.out, 'batch_file');
    assert.ok(path.isAbsolute(batchFile), `batch_file must be absolute, got ${batchFile}`);
    assert.ok(fs.existsSync(path.resolve(deep, batchFile)), 'the batch file must open from the subdirectory');

    const batch = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
    assert.equal(batch.root, root);
    assert.ok(path.isAbsolute(batch.context), 'context (chat.jsonl) must be absolute');
    assert.ok(path.isAbsolute(batch.path), 'the document path must be absolute');
    assert.ok(fs.existsSync(batch.path));
    assert.ok(path.isAbsolute(batch.notes[0].file), 'a note locator must be absolute');
    assert.ok(path.isAbsolute(batch.reference.path), 'the reference document must be absolute too');
    assert.equal(batch.reference.readOnly, true);

    // ... and the display twins stay project-relative, so logs and fixtures
    // do not carry this machine's directory layout.
    assert.equal(batch.fileRel, path.relative(root, batchFile));
    assert.equal(batch.pathRel, DOC);
    assert.equal(batch.notes[0].fileRel, DOC);
    assert.equal(batch.reference.pathRel, 'specs/0099-mini-spec.md');
    assert.equal(field(got.out, 'batch_file_rel'), batch.fileRel);

    // The chat log is a human artefact: it keeps the relative form.
    const chat = fs.readFileSync(path.join(root, 'var', '.sw-agentic-harness', 'sw-specs-editor', '0099-mini-prd', 'chat.jsonl'), 'utf8')
      .split('\n').filter(Boolean).map(l => JSON.parse(l));
    const logged = chat.find(e => e.type === 'batch');
    assert.equal(logged.notes[0].file, DOC, 'the chat log must not carry absolute paths');
  } finally {
    await teardown(root);
  }
});

test('start refuses a document from another tree instead of opening a session for it', async t => {
  if (!(await canBind())) return t.skip('loopback cannot be bound in this sandbox');
  const { root } = gitHostRepo();
  const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'se-other-')));
  try {
    fs.mkdirSync(path.join(other, 'specs'));
    fs.copyFileSync(path.join(root, DOC), path.join(other, DOC));
    const r = await run(['start', '--doc', path.join(other, DOC), '--root', root], root);
    assert.equal(r.code, 2, r.out + r.err);
    assert.match(r.err, /not inside the project root/);
  } finally {
    fs.rmSync(other, { recursive: true, force: true });
    await teardown(root);
  }
});
