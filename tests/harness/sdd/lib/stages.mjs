// The five SDD stages: which skill runs, on which input, and what it must produce.
// Every check is plain code over the run trace and the files on disk: no LLM grades anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flow, logDir, selectedAgent } from './agents.mjs';
import { acIds, metaTable } from './markdown.mjs';
import { preflight } from './preflight.mjs';
import { consoleCmd, phpunit, pluginDirs, pluginInfo, pluginState, productPageHtml, web } from './shopware.mjs';
import { writeReport } from './report.mjs';
import { outside, snapshot } from './workspace.mjs';

// The suite lives in tests/harness/sdd and runs in place, on this repository's own shopware-project/
// (npm run setup, which calls scripts/init-shopware-project.sh), like any other test suite of the repository.
export const SUITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = resolve(SUITE, '../../..');
export const ROOT = join(REPO, 'shopware-project');
if (!existsSync(join(ROOT, '.agents/sw-agentic-harness.lock'))) {
    throw new Error('shopware-project/ with the SDK installed is missing: run npm run setup in tests/harness/sdd first.');
}
export const FEATURE = 'SDD-1';
export const SDD_SKILLS = ['sw-design-requirements', 'sw-design-solution', 'sw-implement-feature', 'sw-verify-feature', 'sw-document-feature'];
// Everything a stage may touch; snapshotted before and restored after every run.
export const WATCH = ['specs', 'docs/project-wiki', 'custom/static-plugins', 'custom/plugins', 'tests/acceptance', 'composer.json', 'composer.lock'];
export const UNATTENDED = 'Run unattended: ask no questions and never wait for an answer; record any gap as an open question.';
// Frozen inputs: the output of a green chain run on shopware-project/, committed, so every stage starts from the same files.
const FIXTURES = join(SUITE, 'fixtures', FEATURE);
const BRIEF = join(SUITE, 'fixtures/brief-free-shipping-note.md');
const NOTE = ['Free shipping on orders over 50 EUR', 'Kostenloser Versand ab 50 EUR Bestellwert'];
const JUNK = [/test-results\//, /playwright-report\//, /\.phpunit/, /\.cache\//, /(^|\/)var\/cache\//];

// The feature's artefacts in specs/, found by the fixed ticket key.
export function featureFiles(root = ROOT) {
    const files = existsSync(join(root, 'specs')) ? readdirSync(join(root, 'specs')).filter((f) => f.startsWith(FEATURE + '-')).map((f) => 'specs/' + f) : [];
    return {
        prd: files.find((f) => !/-(spec|verification|adr-.+)\.md$/.test(f)) ?? null,
        spec: files.find((f) => f.endsWith('-spec.md')) ?? null,
        verification: files.find((f) => f.endsWith('-verification.md')) ?? null,
        adrs: files.filter((f) => /-adr-.+\.md$/.test(f)),
    };
}

const md = (p) => readFileSync(join(ROOT, p), 'utf8');
const acNumbers = (text) => acIds(text).map((id) => id.slice(3)).sort((a, b) => a - b);

// A named check that also records its outcome, so a chain knows whether a stage passed.
function checker(t, state) {
    return (name, fn) => t.test(name, async () => {
        try { await fn(); } catch (e) { state.failed.push(name); throw e; }
    });
}

async function runSkill(t, agent, stage, state) {
    const trace = await agent.run({
        skill: stage.skill,
        args: stage.args(featureFiles()),
        cwd: ROOT,
        logDir: state.logDir,
        timeoutMs: stage.timeoutMin * 60_000,
        budgetUsd: Number(process.env.BUDGET_USD ?? stage.budgetUsd),
    });
    t.diagnostic('log: ' + trace.logFile);
    if (trace.costUsd !== null) t.diagnostic('cost: ' + trace.costUsd.toFixed(2) + ' USD');
    if (trace.tokens) t.diagnostic('tokens: ' + trace.tokens);
    state.cost = (state.cost ?? 0) + (trace.costUsd ?? 0);
    state.tokens = (state.tokens ?? 0) + (trace.tokens ?? 0);
    const check = checker(t, state);
    await check('agent run ends without error', () => assert.equal(trace.exitCode, 0, trace.finalText.slice(-500)));
    await check('flow: skill is discovered by the agent', () => assert.ok(flow.skillDiscovered(trace, stage.skill), 'skill not in the agent skill list'));
    await check('flow: Shopware KB MCP is connected', () => assert.ok(flow.kbConnected(trace), 'KB status: ' + trace.mcpStatus?.ShopwareDevKnowledgeBase));
    await check('flow: skill is loaded', () => assert.ok(flow.skillLoaded(trace, stage.skill), 'skill never loaded'));
    return { trace, check };
}

// The PRD's open questions (section 11) and a fixed answer for each: the recommended option, else A.
// This is how a user resumes the skill ("1A 2A"), made deterministic.
export // A question without options (a verification gap the run cannot close by itself) gets the answer a user would give.
const FREE = '"no preference: decide from the installed code and the docs, record it as an assumption the AC test proves, and close the question"';
function openQuestions(text) {
    const s = text.split(/^## \d+\. Open Questions\s*$/m)[1]?.split(/^## /m)[0] ?? '';
    // A question opens with **Q-n** or **Q-n · Title.** (Codex). An answered question may stay in the section: it carries [x] on one option or an own-answer line "- [x] ✎ text".
    return [...s.matchAll(/^\*\*(Q-\d+)\b[^*\n]*\*\*([\s\S]*?)(?=^\*\*Q-\d+\b|(?![\s\S]))/gm)].filter((m) => !/^- \[x\]/im.test(m[2])).map((m) => {
        const opts = [...m[2].matchAll(/^- \[ \] ([A-Z]):(.*)$/gm)];
        const rec = opts.find((o) => /\(recommended\)/i.test(o[2]));
        return { id: m[1], answer: (rec ?? opts[0])?.[1] ?? FREE, line: m[2].trim().split('\n')[0] };
    });
}

// The skills' own rule: Ready if and only if confidence reaches the threshold and no question is open.
// PRD: Ready for specification at 90%. Spec: Ready for implementation at 100% (5 of 5 criteria).
const READY = {
    prd: { status: 'Ready for specification', min: 90 },
    spec: { status: 'Ready for implementation', min: 100 },
};
function coherent(kind, meta, questions) {
    const pct = parseInt(meta.Confidence, 10);
    const ready = meta.Status === READY[kind].status;
    assert.equal(ready, pct >= READY[kind].min && questions.length === 0, 'Status "' + meta.Status + '" with ' + meta.Confidence + ' and ' + questions.length + ' open question(s)');
}

// Resume rounds, as a user would: answer the open questions, run the skill again on the document, until Ready or MAX_ROUNDS.
async function resume(check, ctx, stage, kind, path, firstCost) {
    let round = 1, text = md(path), cur = metaTable(text), qs = openQuestions(text), cost = firstCost ?? 0;
    await check('artefact: Status matches confidence and open questions', () => coherent(kind, cur, qs));
    while (cur.Status !== READY[kind].status && round < MAX_ROUNDS && qs.length) {
        round++;
        const answers = qs.map((q) => q.id + ': ' + q.answer).join(', ');
        ctx.t.diagnostic('round ' + round + ' answers ' + answers);
        const tr = await ctx.agent.run({ skill: stage.skill, args: path + ' Answers to the open questions: ' + answers + '. Proposed ADRs: accept. ' + UNATTENDED, cwd: ROOT, logDir: ctx.state.logDir, timeoutMs: stage.timeoutMin * 60_000, budgetUsd: Number(process.env.BUDGET_USD ?? stage.budgetUsd), tag: '-round' + round });
        cost += tr.costUsd ?? 0;
        ctx.state.cost = (ctx.state.cost ?? 0) + (tr.costUsd ?? 0);
        ctx.state.tokens = (ctx.state.tokens ?? 0) + (tr.tokens ?? 0);
        ctx.t.diagnostic('round ' + round + ' cost: ' + (tr.costUsd ?? 0).toFixed(2) + ' USD');
        await check('round ' + round + ': run ends without error', () => assert.equal(tr.exitCode, 0, tr.finalText.slice(-500)));
        text = md(path); cur = metaTable(text); qs = openQuestions(text);
        await check('round ' + round + ': Status matches confidence and open questions', () => coherent(kind, cur, qs));
        await check('round ' + round + ': answered questions are closed', () => {
            assert.deepEqual(qs.filter((q) => answers.includes(q.id + ':')).map((q) => q.id), []);
        });
    }
    await check('artefact: ' + READY[kind].status + ' (>= ' + READY[kind].min + '%) within ' + MAX_ROUNDS + ' rounds', () => {
        assert.equal(cur.Status, READY[kind].status, 'after ' + round + ' round(s): ' + cur.Status + ' ' + cur.Confidence + ', open: ' + (qs.map((q) => q.id).join(' ') || 'none'));
    });
    return cur.Status + ', ' + cur.Confidence + ' after ' + round + ' round(s), total ' + cost.toFixed(2) + ' USD';
}

export const MAX_ROUNDS = Number(process.env.MAX_ROUNDS ?? 3);

// The template asks for exactly "fully verified" or "not fully verified"; Codex writes it capitalised and adds the counts
// ("Not fully verified, 5 pass, ..."). The leading verdict is what counts; the extra text is an artefact-quality note.
function verdictOf(meta) {
    return (meta['Overall verdict'] ?? '').trim().toLowerCase().match(/^(not fully verified|fully verified)\b/)?.[1] ?? null;
}

// True when two versions of a document differ only in the status tag after a bold AC id ("- **AC-3** [done]").
function onlyStatusTags(a, b) {
    if (a === undefined) return false;
    const strip = (l) => l.replace(/^(- \*\*AC-\d+\*\*)(?: \[(?:done|partly)\])?/, '$1');
    const x = a.split('\n'), y = b.split('\n');
    return x.length === y.length && x.every((l, i) => l === y[i] || (/^- \*\*AC-\d+\*\*/.test(l) && strip(l) === strip(y[i])));
}

function changes(base) {
    return base.changed().filter((p) => !JUNK.some((re) => re.test(p)));
}

export const STAGES = [
    {
        n: 1, key: 'requirements', skill: 'sw-design-requirements', budgetUsd: 3, timeoutMin: 30,
        input: null,
        args: () => BRIEF + '. ' + UNATTENDED,
        async check(check, trace, base, before, ctx) {
            const f = featureFiles();
            await check('flow: Shopware KB MCP is used', () => assert.ok(flow.kbUsed(trace), 'no ShopwareDevKnowledgeBase call'));
            await check('flow: sw-product-manager is spawned', () => assert.ok(flow.spawned(trace, 'sw-product-manager'), 'no sw-product-manager sub-agent'));
            await check('artefact: PRD specs/' + FEATURE + '-<slug>.md written', () => assert.ok(f.prd, 'no PRD; changed: ' + changes(base).join(', ')));
            if (!f.prd) return;
            const text = md(f.prd), meta = metaTable(text);
            await check('artefact: PRD header has ID, Status, Confidence', () => {
                assert.equal(meta.ID, FEATURE);
                assert.match(meta.Status ?? '', /^(Draft|In progress|Ready for specification)$/);
                assert.match(meta.Confidence ?? '', /^\d{1,3}%$/);
            });
            await check('artefact: PRD has acceptance criteria', () => assert.ok(acIds(text).length > 0, 'no **AC-n**'));
            await check('artefact: PRD has the standard sections', () => {
                for (const h of ['Problem & Goal', 'Scope', 'Acceptance Criteria']) assert.ok(text.includes(h), 'missing section: ' + h);
            });
            const summary = await resume(check, ctx, this, 'prd', f.prd, trace.costUsd);
            await check('contract: writes only under specs/', () => assert.deepEqual(outside(changes(base), [/^specs\//]), []));
            return 'PRD ' + summary;
        },
    },
    {
        n: 2, key: 'solution', skill: 'sw-design-solution', budgetUsd: 4, timeoutMin: 40,
        input: { needs: ['prd'] },
        args: (f) => f.prd + '. ' + UNATTENDED,
        async check(check, trace, base, before, ctx) {
            const f = featureFiles();
            await check('flow: Shopware KB MCP is used', () => assert.ok(flow.kbUsed(trace), 'no ShopwareDevKnowledgeBase call'));
            await check('flow: sw-shopware-architect is spawned', () => assert.ok(flow.spawned(trace, 'sw-shopware-architect'), 'no sw-shopware-architect sub-agent'));
            await check('artefact: spec specs/' + FEATURE + '-<slug>-spec.md written', () => assert.ok(f.spec, 'no spec; changed: ' + changes(base).join(', ')));
            if (!f.spec) return;
            const text = md(f.spec), meta = metaTable(text);
            await check('artefact: spec header has ID, Status, Source PRD', () => {
                assert.equal(meta.ID, FEATURE);
                assert.match(meta.Status ?? '', /^(Draft|In progress|Ready for implementation)$/);
                assert.ok((meta['Source PRD'] ?? '').includes(before.prd), 'Source PRD is ' + meta['Source PRD']);
            });
            await check('artefact: spec covers every PRD acceptance criterion', () => {
                const missing = acNumbers(md(before.prd)).filter((n) => !acNumbers(text).includes(n));
                assert.deepEqual(missing.map((n) => 'AC-' + n), []);
            });
            const summary = await resume(check, ctx, this, 'spec', f.spec, trace.costUsd);
            await check('contract: PRD left unchanged', () => assert.ok(!base.diff().modified.includes(before.prd), 'the PRD was edited'));
            await check('contract: writes only under specs/', () => assert.deepEqual(outside(changes(base), [/^specs\//]), []));
            return 'spec ' + summary;
        },
    },
    {
        n: 3, key: 'implementation', skill: 'sw-implement-feature', budgetUsd: 25, timeoutMin: 120,
        input: { needs: ['prd', 'spec'] },
        args: (f) => f.spec + '. ' + UNATTENDED,
        async check(check, trace, base, before, ctx) {
            const f = featureFiles();
            const plugins = pluginDirs(ROOT).filter((d) => !ctx.pluginsBefore.includes(d));
            await check('flow: a developer or QA sub-agent is spawned', () => assert.ok(flow.spawned(trace, 'sw-php-backend-developer', 'sw-storefront-developer', 'sw-admin-frontend-developer', 'sw-qa-engineer'), 'no specialist sub-agent'));
            await check('flow: sw-verify-feature runs as the final step', () => assert.ok(flow.skillLoaded(trace, 'sw-verify-feature'), 'sw-verify-feature never loaded'));
            await check('artefact: one new plugin', () => assert.equal(plugins.length, 1, 'new plugin dirs: ' + (plugins.join(', ') || 'none')));
            if (plugins.length !== 1) return;
            const info = pluginInfo(ROOT, plugins[0]);
            await check('artefact: plugin installed and active', () => assert.deepEqual(pluginState(ROOT, info.name), { installed: true, active: true }));
            await check('artefact: plugin PHPUnit suite passes', () => { const r = phpunit(ROOT, plugins[0]); assert.equal(r.code, 0, r.out.slice(-1500)); });
            await check('artefact: every AC has a test that names it', () => {
                const tests = changes(base).filter((p) => /(Test\.php|\.spec\.[jt]s)$/.test(p)).map(md).join('\n');
                const missing = acNumbers(md(f.spec)).filter((n) => !new RegExp('AC-?' + n + '\\b').test(tests));
                assert.deepEqual(missing.map((n) => 'AC-' + n), []);
            });
            await check('artefact: verification report written', () => assert.ok(f.verification, 'no specs/' + FEATURE + '-*-verification.md'));
            await check('behaviour: the note is on a real product page', async () => {
                consoleCmd(ROOT, ['cache:clear'], { allowFail: true });
                const page = await productPageHtml(ROOT);
                assert.ok(page, 'no product URL found');
                assert.equal(page.status, 200, page.url);
                assert.ok(NOTE.some((n) => page.html.includes(n)), 'note text not on ' + page.url);
            });
            await check('contract: no wiki pages written', () => assert.deepEqual(changes(base).filter((p) => p.startsWith('docs/')), []));
            return plugins[0];
        },
    },
    {
        n: 4, key: 'verification', skill: 'sw-verify-feature', budgetUsd: 7, timeoutMin: 60,
        input: { needs: ['prd', 'spec', 'plugin'], exclude: /-verification\.md$/ },
        args: (f) => f.spec + '. ' + UNATTENDED,
        async check(check, trace, base) {
            const f = featureFiles();
            for (const v of ['sw-verify-feature-ac-tests', 'sw-verify-feature-architecture', 'sw-verify-feature-code-quality']) {
                await check('flow: ' + v + ' runs', () => assert.ok(flow.skillLoaded(trace, v), v + ' never loaded'));
            }
            await check('flow: three verifier sub-agents', () => assert.ok(flow.agentCalls(trace) >= 3, 'Agent calls: ' + flow.agentCalls(trace)));
            await check('artefact: verification report written', () => assert.ok(f.verification, 'no report; changed: ' + changes(base).join(', ')));
            if (!f.verification) return;
            const text = md(f.verification), meta = metaTable(text);
            await check('artefact: report has an overall verdict', () => assert.ok(verdictOf(meta), 'Overall verdict: ' + meta['Overall verdict']));
            await check('artefact: one verdict row per spec AC', () => {
                const rows = [...text.matchAll(/^\|\s*AC-(\d+)\s*\|\s*(pass|partly|not pass)\s*\|/gm)].map((m) => m[1]);
                const missing = acNumbers(md(f.spec)).filter((n) => !rows.includes(n));
                assert.deepEqual(missing.map((n) => 'AC-' + n), []);
            });
            // sw-verify-feature may set the AC status tag ([done], [partly], none) in the spec and the PRD, nothing else.
            const tagsOnly = (p) => /^specs\/[^/]+\.md$/.test(p) && onlyStatusTags(base.original(p), md(p));
            await check('contract: writes only its own report and the AC status tags', () => assert.deepEqual(outside(changes(base), [/-verification\.md$/]).filter((p) => !tagsOnly(p)), []));
            return verdictOf(meta);
        },
    },
    {
        n: 5, key: 'documentation', skill: 'sw-document-feature', budgetUsd: 4, timeoutMin: 30,
        input: { needs: ['prd', 'spec', 'plugin', 'verification'] },
        args: (f) => f.spec + ' ' + UNATTENDED,
        async check(check, trace, base, before) {
            const pages = base.diff().added.filter((p) => /^docs\/project-wiki\/domains\/[\w-]+\/(storefront|administration)\/[\w-]+\.md$/.test(p));
            // The page status follows the skill's gate: built only when every AC passes, partially-built otherwise.
            const verdict = verdictOf(metaTable(md(before.verification)));
            const expected = verdict === 'fully verified' ? 'built' : 'partially-built';
            await check('artefact: a storefront feature page written', () => assert.ok(pages.some((p) => p.includes('/storefront/')), 'new pages: ' + (pages.join(', ') || 'none')));
            for (const p of pages) {
                const text = md(p);
                await check('artefact: ' + p + ' front matter: status ' + expected + ' (verification: ' + verdict + '), spec linked', () => {
                    const fm = text.split('---')[1] ?? '';
                    assert.match(fm, new RegExp('^status:\\s*' + expected + '\\s*$', 'm'));
                    assert.match(fm, new RegExp('^spec:\\s*specs/' + FEATURE + '-', 'm'));
                });
                await check('artefact: ' + p + ' relative links resolve', () => {
                    const broken = [...text.matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:/.test(l) && !existsSync(join(ROOT, dirname(p), l)));
                    assert.deepEqual(broken, []);
                });
                await check('artefact: ' + p + ' is listed in its domain index', () => {
                    const index = join(dirname(dirname(p)), 'index.md');
                    assert.ok(existsSync(join(ROOT, index)), index + ' missing');
                    assert.ok(md(index).includes(p.split('/').slice(-2).join('/')), 'no link to the page in ' + index);
                });
            }
            await check('contract: writes only under docs/project-wiki/', () => assert.deepEqual(outside(changes(base), [/^docs\/project-wiki\//]), []));
            return pages.join(', ');
        },
    },
];

// --- fixtures: the frozen output of a green chain run, used as the fixed input of the next stage ---

const fixtureDir = (n) => join(FIXTURES, 'after-0' + n);

function listFiles(dir, rel = '', acc = []) {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
        const r = join(rel, e.name);
        e.isDirectory() ? listFiles(dir, r, acc) : acc.push(r);
    }
    return acc;
}

export function freeze(n, base) {
    const d = base.diff();
    const keep = [...d.added, ...d.modified].filter((p) => /^(specs\/|custom\/|tests\/acceptance\/)/.test(p) && !JUNK.some((re) => re.test(p)));
    rmSync(fixtureDir(n), { recursive: true, force: true });
    for (const p of keep) { mkdirSync(dirname(join(fixtureDir(n), p)), { recursive: true }); cpSync(join(ROOT, p), join(fixtureDir(n), p)); }
    return keep;
}

function installPlugins(dirs) {
    for (const dir of dirs) {
        const info = pluginInfo(ROOT, dir);
        web(ROOT, ['composer', 'require', info.package + ':*', '--no-interaction', '--no-scripts']);
        consoleCmd(ROOT, ['plugin:refresh']);
        consoleCmd(ROOT, ['plugin:install', '--activate', info.name]);
    }
    if (dirs.length) consoleCmd(ROOT, ['cache:clear'], { allowFail: true });
}

// Copies the frozen input of stage n into the project; false when no green run has frozen it yet.
function installFixture(stage) {
    const src = fixtureDir(stage.n - 1);
    if (!existsSync(src)) return false;
    const files = listFiles(src).filter((p) => !(stage.input.exclude?.test(p)));
    for (const p of files) { mkdirSync(dirname(join(ROOT, p)), { recursive: true }); cpSync(join(src, p), join(ROOT, p)); }
    const plugins = [...new Set(files.filter((p) => p.startsWith('custom/')).map((p) => p.split('/').slice(0, 3).join('/')))];
    installPlugins(plugins);
    const f = featureFiles();
    const missing = stage.input.needs.filter((k) => k === 'plugin' ? plugins.length === 0 : !f[k]);
    if (missing.length) throw new Error('fixture ' + src + ' lacks: ' + missing.join(', '));
    return true;
}

// Puts the project back: uninstall plugins the run added, restore every watched file, re-sync composer.
export function teardown(ws, pluginsBefore) {
    if (process.env.KEEP === '1') return;
    const added = pluginDirs(ROOT).filter((d) => !pluginsBefore.includes(d)).map((d) => pluginInfo(ROOT, d));
    for (const p of added) consoleCmd(ROOT, ['plugin:uninstall', p.name], { allowFail: true });
    const d = ws.restore();
    // A plugin folder the run added goes entirely, including what the snapshot skips (node_modules, vendor, tool caches).
    for (const p of added) rmSync(join(ROOT, p.dir), { recursive: true, force: true });
    if ([...d.added, ...d.modified, ...d.deleted].some((p) => p.startsWith('composer.'))) web(ROOT, ['composer', 'install', '--no-interaction', '--no-scripts'], { allowFail: true });
    if (added.length) { consoleCmd(ROOT, ['plugin:refresh'], { allowFail: true }); consoleCmd(ROOT, ['cache:clear'], { allowFail: true }); }
}

function assertReady(agent) {
    const missing = preflight(ROOT, agent.name);
    assert.deepEqual(missing, [], 'environment not ready:\n' + missing.join('\n'));
    assert.deepEqual(featureFiles().prd ?? featureFiles().spec, null, 'specs/' + FEATURE + '-* already exists: remove it before running the suite');
}

// One line of the run report: no paths, no session ids.
function row(stage, state, summary, started) {
    return { stage: stage.n + ' ' + stage.skill, failed: [...state.failed], summary, seconds: Math.round((Date.now() - started) / 1000), cost: state.cost ?? 0, tokens: state.tokens ?? 0 };
}

// One stage on its frozen input, isolated: everything is restored afterwards.
export function stageTest(key) {
    const agent = selectedAgent();
    const stage = STAGES.find((s) => s.key === key);
    test('[' + agent.name + '] stage ' + stage.n + ' ' + stage.skill, async (t) => {
        assertReady(agent);
        const ws = snapshot(ROOT, WATCH);
        const pluginsBefore = pluginDirs(ROOT);
        t.after(() => teardown(ws, pluginsBefore));
        if (stage.input && !installFixture(stage)) { t.skip('no frozen input yet: run FREEZE=1 npm run e2e once'); return; }
        const before = featureFiles();
        const base = snapshot(ROOT, WATCH);
        const state = { failed: [], logDir: logDir(SUITE) };
        const started = Date.now();
        let summary = null;
        try {
            const { trace, check } = await runSkill(t, agent, stage, state);
            summary = await stage.check(check, trace, base, before, { pluginsBefore, agent, state, t });
            if (summary) t.diagnostic(summary);
        } finally {
            t.diagnostic('report: ' + writeReport(agent.name, 'stage-0' + stage.n, [row(stage, state, summary, started)]));
        }
        // FREEZE=1: a green stage stores its output (and its input) as the next stage's fixture.
        if (process.env.FREEZE === '1' && stage.n < STAGES.length) t.diagnostic(state.failed.length ? 'not frozen: ' + state.failed.join('; ') : 'frozen after stage ' + stage.n + ': ' + freeze(stage.n, ws).length + ' files');
    });
}

// All five stages in a row on the live output of the previous one. FREEZE=1 stores each green stage's output as a fixture.
export function chainTest() {
    const agent = selectedAgent();
    test('[' + agent.name + '] SDD chain: requirements to documentation', async (t) => {
        assertReady(agent);
        const ws = snapshot(ROOT, WATCH);
        const pluginsBefore = pluginDirs(ROOT);
        t.after(() => teardown(ws, pluginsBefore));
        const dir = logDir(SUITE);
        const rows = [];
        t.after(() => t.diagnostic('report: ' + writeReport(agent.name, 'chain', rows)));
        for (const stage of STAGES) {
            const state = { failed: [], logDir: dir };
            const started = Date.now();
            let summary = null;
            await t.test('stage ' + stage.n + ' ' + stage.skill, async (st) => {
                try {
                    const before = featureFiles();
                    const base = snapshot(ROOT, WATCH);
                    const { trace, check } = await runSkill(st, agent, stage, state);
                    summary = await stage.check(check, trace, base, before, { pluginsBefore, agent, state, t: st });
                    if (summary) st.diagnostic(summary);
                } finally { rows.push(row(stage, state, summary, started)); }
            });
            if (state.failed.length) { t.diagnostic('chain stopped at stage ' + stage.n + ': ' + state.failed.join('; ')); break; }
            if (process.env.FREEZE === '1' && stage.n < STAGES.length) t.diagnostic('frozen after stage ' + stage.n + ': ' + freeze(stage.n, ws).length + ' files');
        }
    });
}
