// Layer 0: deterministic, no LLM, no cost. Is the SDD flow wired for every agent?
// Covers the flow failures of the task: skills not picked up, agents not spawning, MCP not connecting, hooks broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AGENTS } from './lib/agents.mjs';
import { mcpClient } from './lib/mcp.mjs';
import { ROOT, SDD_SKILLS } from './lib/stages.mjs';

const KB = 'ShopwareDevKnowledgeBase';
const lock = JSON.parse(readFileSync(join(ROOT, '.agents/sw-agentic-harness.lock'), 'utf8'));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const names = (dir, ext) => existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)) : [];
const skillFiles = (dir) => {
    const out = [];
    const walk = (d) => { for (const e of readdirSync(join(ROOT, d), { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : out.push(join(d, e.name)); };
    walk(dir);
    return out;
};
// Every sub-agent and skill the harness ships, whatever the agent: a name the SDD skills mention must exist for each agent.
const dirs = (d) => existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d)) : [];
const ALL_AGENTS = new Set([...names('.claude/agents', '.md'), ...names('.codex/agents', '.toml')]);
const ALL_SKILLS = new Set([...dirs('.claude/skills'), ...dirs('.agents/skills')]);
// Agents the harness was installed for in this project; AGENT narrows it to one.
const installed = Object.values(AGENTS).filter((a) => lock.agents?.[a.host] && (!process.env.AGENT || process.env.AGENT === a.name));

test('harness is installed for at least one agent', () => assert.ok(installed.length > 0, 'lock agents: ' + Object.keys(lock.agents ?? {}).join(', ')));

for (const agent of installed) {
    test('[' + agent.name + '] harness install', async (t) => {

        for (const skill of SDD_SKILLS) {
            const dir = join(agent.skillsDir, skill);
            await t.test(skill + ': SKILL.md present with matching name', () => {
                assert.ok(existsSync(join(ROOT, dir, 'SKILL.md')), dir + '/SKILL.md missing');
                const fm = read(join(dir, 'SKILL.md')).split('---')[1] ?? '';
                assert.match(fm, new RegExp('^name:\\s*' + skill + '\\s*$', 'm'), 'frontmatter name is not ' + skill);
                assert.match(fm, /^description:\s*\S/m, 'frontmatter has no description');
            });
            if (!existsSync(join(ROOT, dir))) continue;
            const files = skillFiles(dir);
            const text = files.filter((f) => f.endsWith('.md')).map(read).join('\n');
            await t.test(skill + ': every reference file it names exists', () => {
                // A reference may point into another skill named on the same line ("the sw-setup skill's reference/rows.md").
                const missing = [];
                for (const line of text.split('\n')) {
                    const others = line.match(/\bsw-[a-z]+(?:-[a-z]+)*\b/g) ?? [];
                    for (const r of line.match(/reference\/[\w./-]+\.md/g) ?? []) {
                        const found = [dir, ...others.map((o) => join(agent.skillsDir, o))].some((d) => existsSync(join(ROOT, d, r)));
                        if (!found) missing.push(r);
                    }
                }
                assert.deepEqual([...new Set(missing)], []);
            });
            await t.test(skill + ': every sub-agent and skill it names is installed', () => {
                const mentioned = [...new Set(text.match(/\bsw-[a-z]+(?:-[a-z]+)*\b/g) ?? [])];
                const missing = mentioned.filter((n) =>
                    (ALL_AGENTS.has(n) && !existsSync(join(ROOT, agent.agentsDir, n + agent.agentExt))) ||
                    (ALL_SKILLS.has(n) && !existsSync(join(ROOT, agent.skillsDir, n, 'SKILL.md'))));
                assert.deepEqual(missing, []);
            });
            await t.test(skill + ': files match the harness lock (no drift)', () => {
                const drift = [];
                for (const f of files) {
                    const entry = lock.files?.[f];
                    if (!entry) { drift.push(f + ' (not in lock)'); continue; }
                    const hash = 'sha256:' + createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');
                    if (entry.hash !== hash) drift.push(f + ' (changed)');
                }
                assert.deepEqual(drift, []);
            });
        }

        await t.test('KB MCP server is declared for the agent', () => {
            if (agent.name === 'claude') assert.ok(JSON.parse(read('.mcp.json')).mcpServers?.[KB], KB + ' missing from .mcp.json');
            else assert.match(read('.codex/config.toml'), new RegExp('^\\[mcp_servers\\.' + KB + '\\]', 'm'), KB + ' missing from .codex/config.toml');
        });
        await t.test('hook scripts referenced by the agent config exist', () => {
            const cfg = agent.name === 'claude' ? read('.claude/settings.json') : read('.codex/hooks.json');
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
