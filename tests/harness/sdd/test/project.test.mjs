// Restoring the project, on a temporary folder: no shop, the console and composer calls are only recorded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { addedPluginDirs, startState, teardown } from '../lib/project.mjs';
import { WATCH } from '../lib/stages.mjs';
import { snapshot } from '../lib/workspace.mjs';

function project(t, prepare = () => {}) {
    const root = mkdtempSync(join(tmpdir(), 'sdd-restore-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const put = (p, text) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), text); };
    put('specs/note.md', 'mine');
    put('custom/plugins/Mine/src/own.php', 'mine');
    put('custom/plugins/Mine/node_modules/dep.js', 'mine');
    mkdirSync(join(root, 'custom/static-plugins/Empty'), { recursive: true });
    mkdirSync(join(root, 'custom/plugins'), { recursive: true });
    prepare(root, put);
    const ws = snapshot(root, WATCH);
    const before = startState(root);
    const calls = [];
    const fake = (rootDir, args) => { calls.push(args.join(' ')); return { code: 0 }; };
    return { root, put, calls, ws, restore: () => teardown(root, ws, before, { console: fake, web: fake }) };
}

test('a folder that existed before is never removed, a new one goes entirely', (t) => {
    const { root, put, calls, restore } = project(t);
    put('custom/plugins/Mine/composer.json', JSON.stringify({ name: 'x/mine', extra: { 'shopware-plugin-class': 'X\\Mine' } }));
    put('custom/plugins/New/node_modules/dep.js', 'run');
    put('custom/static-plugins/Empty/added.php', 'run');
    put('specs/note.md', 'edited');
    restore();
    assert.ok(existsSync(join(root, 'custom/plugins/Mine/src/own.php')));
    assert.ok(existsSync(join(root, 'custom/plugins/Mine/node_modules/dep.js')));
    assert.ok(existsSync(join(root, 'custom/static-plugins/Empty')), 'a folder that was empty before stays');
    assert.ok(!existsSync(join(root, 'custom/plugins/Mine/composer.json')));
    assert.ok(!existsSync(join(root, 'custom/static-plugins/Empty/added.php')));
    assert.ok(!existsSync(join(root, 'custom/plugins/New')));
    assert.equal(readFileSync(join(root, 'specs/note.md'), 'utf8'), 'mine');
    assert.ok(calls.includes('plugin:uninstall Mine'));
});

test('a broken composer.json in a new plugin is reported and the files are still restored', (t) => {
    const { root, put, calls, restore } = project(t);
    put('custom/plugins/Broken/composer.json', '{ not json');
    put('specs/note.md', 'edited');
    put('specs/added.md', 'run');
    assert.throws(restore, /uninstall the plugin in custom\/plugins\/Broken/);
    assert.equal(readFileSync(join(root, 'specs/note.md'), 'utf8'), 'mine');
    assert.ok(!existsSync(join(root, 'specs/added.md')));
    assert.ok(!existsSync(join(root, 'custom/plugins/Broken')));
    assert.ok(calls.includes('plugin:refresh'));
});

const text = (path) => readFileSync(path, 'utf8');
const isLink = (path) => lstatSync(path).isSymbolicLink();
const rootUser = process.getuid?.() === 0;

function outside(t) {
    const dir = mkdtempSync(join(tmpdir(), 'sdd-outside-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, 'keep.txt'), 'mine');
    return dir;
}

test('a link the run made to a folder of the project is removed, what it points to stays', (t) => {
    const { root, ws, restore } = project(t, (r, put) => put('custom/static-plugins/Stat/src/own.php', 'mine'));
    symlinkSync('../static-plugins/Stat', join(root, 'custom/plugins/Stat'));
    assert.deepEqual(ws.diff(), { added: ['custom/plugins/Stat'], modified: [], deleted: [] });
    assert.ok(!ws.paths().some((p) => p.startsWith('custom/plugins/Stat')), 'not followed by the copies either');
    restore();
    assert.equal(text(join(root, 'custom/static-plugins/Stat/src/own.php')), 'mine');
    assert.throws(() => lstatSync(join(root, 'custom/plugins/Stat')), /ENOENT/);
});

test('a link the run made to a folder outside the project is removed, the folder is untouched', (t) => {
    const away = outside(t);
    const { root, ws, restore } = project(t, (r, put) => put('specs/assets/logo.txt', 'mine'));
    symlinkSync(away, join(root, 'specs/outside'));
    // In place of a folder and in place of a file the user has.
    rmSync(join(root, 'specs/assets'), { recursive: true });
    symlinkSync(away, join(root, 'specs/assets'));
    unlinkSync(join(root, 'specs/note.md'));
    symlinkSync(join(away, 'keep.txt'), join(root, 'specs/note.md'));
    assert.ok(!ws.paths().some((p) => p.includes('keep.txt')));
    restore();
    assert.equal(text(join(away, 'keep.txt')), 'mine');
    assert.ok(!isLink(join(root, 'specs/note.md')) && !isLink(join(root, 'specs/assets')));
    assert.equal(text(join(root, 'specs/note.md')), 'mine');
    assert.equal(text(join(root, 'specs/assets/logo.txt')), 'mine');
    assert.ok(!existsSync(join(root, 'specs/outside')));
});

test('a link that existed before stays, and a replaced, retargeted or deleted one is put back', (t) => {
    const away = outside(t), other = outside(t);
    const { root, restore } = project(t, (r) => {
        for (const n of ['same', 'replaced', 'retargeted', 'deleted']) symlinkSync(away, join(r, 'specs', n));
        mkdirSync(join(r, 'vendor/x'), { recursive: true });
        symlinkSync('../../custom/plugins/Mine', join(r, 'vendor/x/mine'));
    });
    writeFileSync(join(root, 'specs/same/added.md'), 'run');
    for (const n of ['replaced', 'retargeted', 'deleted']) unlinkSync(join(root, 'specs', n));
    mkdirSync(join(root, 'specs/replaced'));
    writeFileSync(join(root, 'specs/replaced/new.md'), 'run');
    symlinkSync(other, join(root, 'specs/retargeted'));
    restore();
    for (const n of ['same', 'replaced', 'retargeted', 'deleted']) assert.equal(readlinkSync(join(root, 'specs', n)), away, n);
    assert.equal(text(join(away, 'keep.txt')), 'mine');
    assert.equal(text(join(other, 'keep.txt')), 'mine');
    assert.ok(!existsSync(join(away, 'added.md')), 'a file the run wrote through an old link is removed');
    assert.equal(readlinkSync(join(root, 'vendor/x/mine')), '../../custom/plugins/Mine', 'vendor is not touched');
});

test('an old link is not followed once the run put a new link behind it', (t) => {
    const away = outside(t);
    const { root, restore } = project(t, (r, put) => {
        put('custom/static-plugins/Stat/own.php', 'mine');
        symlinkSync('../static-plugins/Stat', join(r, 'custom/plugins/Alias'));
    });
    rmSync(join(root, 'custom/static-plugins/Stat'), { recursive: true });
    symlinkSync(away, join(root, 'custom/static-plugins/Stat'));
    restore();
    assert.equal(text(join(away, 'keep.txt')), 'mine');
    assert.equal(text(join(root, 'custom/plugins/Alias/own.php')), 'mine');
});

test('unreadable files do not stop the restore of the others', { skip: rootUser }, (t) => {
    const { root, put, restore } = project(t, (r, p) => { p('specs/locked.md', 'mine'); p('specs/closed/a.md', 'mine'); });
    put('specs/note.md', 'edited');
    put('specs/locked.md', 'edited');
    put('specs/new.md', 'run');
    chmodSync(join(root, 'specs/locked.md'), 0o000);
    chmodSync(join(root, 'specs/new.md'), 0o000);
    chmodSync(join(root, 'specs/closed'), 0o000);
    try { assert.throws(restore, /not restored: .*specs\/closed/); }
    finally { chmodSync(join(root, 'specs/closed'), 0o755); } // or the temporary folder cannot be removed
    assert.equal(text(join(root, 'specs/note.md')), 'mine');
    assert.equal(text(join(root, 'specs/locked.md')), 'mine');
    assert.ok(!existsSync(join(root, 'specs/new.md')));
});

test('an unreadable file at the start is named, so that collect can stop', { skip: rootUser }, (t) => {
    const { ws } = project(t, (r, put) => { put('specs/locked.md', 'mine'); chmodSync(join(r, 'specs/locked.md'), 0o000); });
    assert.deepEqual(ws.unreadable, ['specs/locked.md']);
});

const composer = (name) => JSON.stringify({ name: 'x/' + name.toLowerCase(), extra: { 'shopware-plugin-class': 'X\\' + name } });
const uninstalls = (calls) => calls.filter((c) => c.includes('plugin:uninstall')).map((c) => c.split(' ').pop());

test('a link to a plugin that was there before uninstalls nothing', (t) => {
    const { root, ws, calls, restore } = project(t, (r, put) => put('custom/static-plugins/Stat/composer.json', composer('Stat')));
    symlinkSync('../static-plugins/Stat', join(root, 'custom/plugins/Stat'));
    assert.deepEqual(addedPluginDirs(root, ws, ['custom/static-plugins/Stat']), []);
    restore();
    assert.deepEqual(uninstalls(calls), []);
    assert.ok(existsSync(join(root, 'custom/static-plugins/Stat/composer.json')));
});

test('a new folder with the name of an old plugin is reported, not uninstalled', (t) => {
    const { root, put, calls, restore } = project(t, (r, p) => {
        p('custom/static-plugins/Stat/composer.json', composer('Stat'));
        p('composer.lock', JSON.stringify({ packages: [JSON.parse(composer('Store'))] }));
    });
    put('custom/plugins/Copy/composer.json', composer('Stat'));
    put('custom/plugins/Other/composer.json', composer('Store'));
    assert.throws(restore, (e) => /custom\/plugins\/Copy.*name Stat.*not uninstalled/.test(e.message) && /custom\/plugins\/Other.*name Store/.test(e.message));
    assert.deepEqual(uninstalls(calls), []);
    assert.ok(!existsSync(join(root, 'custom/plugins/Copy')));
});

test('a new plugin and the link to it are uninstalled once, through the real folder', (t) => {
    const { root, put, ws, calls, restore } = project(t);
    put('custom/static-plugins/Fresh/composer.json', composer('Fresh'));
    symlinkSync('../static-plugins/Fresh', join(root, 'custom/plugins/Fresh'));
    assert.deepEqual(addedPluginDirs(root, ws, []), ['custom/static-plugins/Fresh']);
    restore();
    assert.deepEqual(uninstalls(calls), ['Fresh']);
    assert.ok(!existsSync(join(root, 'custom/static-plugins/Fresh')));
});
