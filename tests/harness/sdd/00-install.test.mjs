// Layer 0: deterministic, no LLM, no cost. Is the SDD flow wired in the project as it is installed?
// Skills and sub-agents are read from where the installation puts them: the installer copies or the plugin sw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectInstall } from './lib/install.mjs';
import { mcpClient } from './lib/mcp.mjs';
import { KB, SDD_SKILLS } from './lib/stages.mjs';

const ROOT = process.env.SDD_PROJECT ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../shopware-project');
assert.ok(existsSync(ROOT), 'no Shopware project at ' + ROOT + ': create it and install the harness (README.md, Before a run)');
let pluginList = null;
try { pluginList = JSON.parse(execFileSync('claude', ['plugin', 'list', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { /* no claude CLI */ }

const installs = ['claude', 'codex'].map((agent) => ({ agent, ...detectInstall({ root: ROOT, agent, pluginList }) }))
    .filter((i) => i.mode && (!process.env.AGENT || process.env.AGENT === i.agent));

const names = (dir, ext) => existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)) : [];
const dirs = (dir) => existsSync(dir) ? readdirSync(dir) : [];
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
// Every sub-agent and skill any installation has: a name the SDD skills mention must exist for each of them.
const ALL_AGENTS = new Set(installs.flatMap((i) => names(i.agentsDir, i.agentExt)));
const ALL_SKILLS = new Set(installs.flatMap((i) => dirs(i.skillsDir)));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('harness is installed for at least one agent', () => assert.ok(installs.length > 0, 'no installer copy and no enabled plugin sw'));

for (const install of installs) {
    test('[' + install.agent + '] harness install, ' + install.mode + ' mode', async (t) => {
        for (const skill of SDD_SKILLS) {
            const dir = join(install.skillsDir, skill);
            await t.test(skill + ': SKILL.md present with matching name', () => {
                assert.ok(existsSync(join(dir, 'SKILL.md')), dir + '/SKILL.md missing');
                const fm = readFileSync(join(dir, 'SKILL.md'), 'utf8').split('---')[1] ?? '';
                assert.match(fm, new RegExp('^name:\\s*' + skill + '\\s*$', 'm'), 'frontmatter name is not ' + skill);
                assert.match(fm, /^description:\s*\S/m, 'frontmatter has no description');
            });
            if (!existsSync(dir)) continue;
            const text = walk(dir).filter((f) => f.endsWith('.md')).map((f) => readFileSync(f, 'utf8')).join('\n');
            await t.test(skill + ': every reference file it names exists', () => {
                // A reference may point into another skill named on the same line ("the sw-setup skill's reference/rows.md").
                const missing = [];
                for (const line of text.split('\n')) {
                    const others = line.match(/\bsw-[a-z]+(?:-[a-z]+)*\b/g) ?? [];
                    for (const r of line.match(/reference\/[\w./-]+\.md/g) ?? []) {
                        if (![dir, ...others.map((o) => join(install.skillsDir, o))].some((d) => existsSync(join(d, r)))) missing.push(r);
                    }
                }
                assert.deepEqual([...new Set(missing)], []);
            });
            await t.test(skill + ': every sub-agent and skill it names is installed', () => {
                const mentioned = [...new Set(text.match(/\bsw-[a-z]+(?:-[a-z]+)*\b/g) ?? [])];
                const missing = mentioned.filter((n) =>
                    (ALL_AGENTS.has(n) && !existsSync(join(install.agentsDir, n + install.agentExt))) ||
                    (ALL_SKILLS.has(n) && !existsSync(join(install.skillsDir, n, 'SKILL.md'))));
                assert.deepEqual(missing, []);
            });
        }

        await t.test('KB MCP server is declared for the agent', () => {
            if (install.agent === 'claude') assert.ok(JSON.parse(read('.mcp.json')).mcpServers?.[KB], KB + ' missing from .mcp.json');
            else assert.match(read('.codex/config.toml'), new RegExp('^\\[mcp_servers\\.' + KB + '\\]', 'm'), KB + ' missing from .codex/config.toml');
        });
        await t.test('hook scripts referenced by the agent config exist', () => {
            if (install.mode === 'plugin') {
                const plugin = dirname(install.skillsDir);
                const hooks = join(plugin, 'hooks');
                const cfg = dirs(hooks).filter((f) => f.endsWith('.json')).map((f) => readFileSync(join(hooks, f), 'utf8')).join('\n');
                const scripts = [...cfg.matchAll(/CLAUDE_PLUGIN_ROOT\}\/([\w./-]+\.mjs)/g)].map((m) => m[1]);
                assert.deepEqual(scripts.filter((s) => !existsSync(join(plugin, s))), []);
                return;
            }
            const cfg = install.agent === 'claude' ? read('.claude/settings.json') : read('.codex/hooks.json');
            const scripts = [...new Set(cfg.match(/\.(?:claude|codex)\/hooks\/[\w.-]+/g) ?? [])];
            assert.deepEqual(scripts.filter((s) => !existsSync(join(ROOT, s))), []);
        });
    });
}

test('KB MCP answers over stdio', async (t) => {
    const kb = await mcpClient(ROOT, KB);
    t.after(() => kb.close());
    const tools = (await kb.listTools()).map((x) => x.name);
    await t.test('exposes grep_docs, read_doc, kb_status', () => {
        for (const n of ['grep_docs', 'read_doc', 'kb_status']) assert.ok(tools.includes(n), n + ' missing, got: ' + tools.join(', '));
    });
    await t.test('kb_status reports no error', async () => {
        const r = await kb.call('kb_status', {});
        assert.equal(r.isError, false, r.text);
    });
    await t.test('finds Shopware docs under platform/', async () => {
        const r = await kb.call('grep_docs', { pattern: 'EntityDefinition', path: 'platform', mode: 'files' });
        assert.equal(r.isError, false, r.text);
        assert.match(r.text, /platform\//);
    });
    await t.test('finds the project wiki under project/', async () => {
        const r = await kb.call('grep_docs', { pattern: 'Catalogues', path: 'project', mode: 'files' });
        assert.equal(r.isError, false, r.text);
        assert.match(r.text, /project\//);
    });
});
