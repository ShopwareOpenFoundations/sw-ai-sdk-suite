import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { detectInstall } from '../lib/install.mjs';
import { editorCommand } from '../lib/editor.mjs';

function project(t, files) {
    const root = mkdtempSync(join(tmpdir(), 'sdd-project-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const [p, data] of Object.entries(files)) {
        mkdirSync(dirname(join(root, p)), { recursive: true });
        writeFileSync(join(root, p), typeof data === 'string' ? data : JSON.stringify(data));
    }
    return root;
}
const LOCK = '.agents/sw-agentic-harness.lock';
const plugin = (root, extra = {}) => ({ id: 'sw@any-marketplace', version: '1.2.3', scope: 'project', enabled: true, installPath: '/cache/sw', projectPath: root, ...extra });

test('claude installer copies', (t) => {
    const root = project(t, { [LOCK]: { agents: { 'claude-code': {} } }, '.claude/skills/sw-design-requirements/SKILL.md': 'x' });
    const found = detectInstall({ root, agent: 'claude', pluginList: [], home: root });
    assert.equal(found.mode, 'installer');
    assert.equal(found.skillsDir, join(root, '.claude/skills'));
    assert.deepEqual(found.disagreements, []);
});

test('claude plugin, matched by its name under any marketplace', (t) => {
    const root = project(t, { [LOCK]: { agents: { 'claude-code': { mode: 'plugin' } } }, '.claude/settings.json': { enabledPlugins: { 'sw@any-marketplace': true } } });
    const found = detectInstall({ root, agent: 'claude', pluginList: [plugin(root)], home: join(root, 'home') });
    assert.equal(found.mode, 'plugin');
    assert.equal(found.skillsDir, join('/cache/sw', 'skills'));
    assert.equal(found.pluginVersion, '1.2.3');
    assert.deepEqual(found.disagreements, []);
});

test('sources that disagree are all recorded', (t) => {
    const root = project(t, { [LOCK]: { agents: { 'claude-code': { mode: 'installer' } } }, '.claude/skills/sw-design-requirements/SKILL.md': 'x' });
    const found = detectInstall({ root, agent: 'claude', pluginList: [plugin(root)], home: root });
    assert.equal(found.mode, 'installer');
    assert.equal(found.sources.pluginList.length, 1);
    assert.match(found.disagreements.join(), /installer copies are present/);
});

test('a plugin of another project or a disabled one is not an installation', (t) => {
    const root = project(t, {});
    for (const extra of [{ projectPath: '/elsewhere' }, { enabled: false }]) {
        assert.equal(detectInstall({ root, agent: 'claude', pluginList: [plugin(root, extra)], home: root }).mode, null);
    }
});

test('codex has the installer mode', (t) => {
    const root = project(t, { [LOCK]: { agents: { codex: {} } }, '.agents/skills/sw-design-requirements/SKILL.md': 'x' });
    assert.equal(detectInstall({ root, agent: 'codex', home: root }).mode, 'installer');
});

test('the editor start command is taken from the installed skill', () => {
    assert.deepEqual(editorCommand('text\nnpx -y @shopware-ag/sw-agentic-harness@0.1.21 sw-specs-editor guide\n'), { cmd: 'npx', args: ['-y', '@shopware-ag/sw-agentic-harness@0.1.21'] });
    assert.deepEqual(editorCommand('node ../sw-agentic-harness/lib/cli.mjs sw-specs-editor guide'), { cmd: 'node', args: ['../sw-agentic-harness/lib/cli.mjs'] });
    assert.equal(editorCommand('npx -y something-else sw-specs-editor guide'), null);
});
