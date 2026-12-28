#!/usr/bin/env node
// Evidence collection: runs the SDD skills headless on the Shopware project as it is and saves what happened.
// It judges nothing. analyze.mjs reads the evidence folder and is the only place that does.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { AGENTS, stopAgent } from './lib/agents.mjs';
import { collectEditor } from './lib/editor.mjs';
import { detectInstall } from './lib/install.mjs';
import { metaTable, openQuestions } from './lib/markdown.mjs';
import { preflight } from './lib/preflight.mjs';
import { addedPluginDirs, installFixture, startState, teardown } from './lib/project.mjs';
import { consoleCmd, phpunit, pluginDirs, pluginInfo, pluginState, productPageHtml } from './lib/shopware.mjs';
import { FEATURE, JUNK, MAX_ROUNDS, READY, STAGES, UNATTENDED, WATCH, featureFiles } from './lib/stages.mjs';
import { snapshot } from './lib/workspace.mjs';

const SUITE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(SUITE, '../../..');
const EVIDENCE_FORMAT = 1;
const USAGE = 'usage: node collect.mjs [--agent claude|codex] [--stage 1..5|<key>] [--model M] [--budget-usd N] [--keep] [--project DIR]\n'
    + 'Without --stage the whole chain runs. Stages: ' + STAGES.map((s) => s.n + ' ' + s.key).join(', ');

const stop = (message) => { console.error(message); process.exit(2); };
const now = () => new Date().toISOString();

const { values: opt } = parseArgs({ options: {
    agent: { type: 'string', default: 'claude' }, stage: { type: 'string' }, model: { type: 'string' }, 'budget-usd': { type: 'string' },
    keep: { type: 'boolean', default: false }, project: { type: 'string' }, help: { type: 'boolean', default: false },
} });
if (opt.help) { console.log(USAGE); process.exit(0); }
const agent = AGENTS[opt.agent] ?? stop(USAGE);
const stages = opt.stage ? STAGES.filter((s) => s.key === opt.stage || String(s.n) === opt.stage) : STAGES;
if (!stages.length) stop(USAGE);
const root = resolve(opt.project ?? join(REPO, 'shopware-project'));

if (!existsSync(root)) stop('No Shopware project at ' + root + ': create it first (tests/harness/sdd/README.md, Before a run).');
const sh = (cmd, args, cwd = root) => { try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 }).trim(); } catch { return null; } };

let pluginList = null;
if (agent.name === 'claude') { try { pluginList = JSON.parse(sh('claude', ['plugin', 'list', '--json'])); } catch { /* recorded as not available */ } }
if (!Array.isArray(pluginList)) pluginList = null;
const install = detectInstall({ root, agent: agent.name, pluginList });
if (!install.mode) stop('The harness is not installed for ' + agent.name + ' in ' + root + '. Install it with the installer'
    + (agent.name === 'claude' ? ', or enable the plugin sw for this project' : '') + ' (tests/harness/sdd/README.md, Before a run). Collection installs nothing.');
const missing = preflight(root, agent.name);
if (missing.length) stop('Environment not ready:\n' + missing.join('\n'));
const existing = featureFiles(snapshot(root, ['specs']).paths());
if (existing.prd ?? existing.spec) stop('specs/' + FEATURE + '-* already exists in the project: remove it before a run.');

const ws = snapshot(root, WATCH);
if (ws.unreadable.length) stop('Not readable, so it could not be restored after a run: ' + ws.unreadable.join(', '));

const dir = join(SUITE, '.runs', now().replace(/[:.]/g, '-'));
mkdirSync(dir, { recursive: true });
const save = (rel, data) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), data); return rel; };
const saveJson = (rel, data) => save(rel, JSON.stringify(data, null, 2) + '\n');

const composerCore = () => {
    try {
        const lock = JSON.parse(readFileSync(join(root, 'composer.lock'), 'utf8'));
        return [...lock.packages, ...(lock['packages-dev'] ?? [])].find((p) => p.name === 'shopware/core')?.version ?? null;
    } catch { return null; }
};
const manifest = {
    evidenceFormat: EVIDENCE_FORMAT,
    suiteVersion: JSON.parse(readFileSync(join(SUITE, 'package.json'), 'utf8')).version,
    agent: agent.name,
    cliVersion: sh(agent.binary, ['--version']),
    modelRequested: opt.model ?? null,
    model: null,
    shopwareVersion: composerCore(),
    harnessVersion: install.harnessVersion,
    commit: sh('git', ['rev-parse', 'HEAD'], REPO),
    commitDirty: Boolean(sh('git', ['status', '--porcelain'], REPO)),
    projectRoot: root,
    home: homedir(),
    feature: FEATURE,
    scope: opt.stage ? 'stage' : 'chain',
    stagesRequested: stages.map((s) => s.key),
    install,
    startedAt: now(),
    endedAt: null,
    stages: [],
    editor: null,
    collectionErrors: [],
};
const writeManifest = () => saveJson('manifest.json', manifest);
writeManifest();
console.log('evidence: ' + dir + '\ninstall mode: ' + install.mode);

// Ctrl-C and kill stop the agent and the collection, never the restore. SIGKILL cannot be caught.
const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
const onSignal = (signal) => {
    if (manifest.interrupted) { console.error('already stopping, please wait'); return; }
    manifest.interrupted = { signal, at: now() };
    stopAgent();
    writeManifest();
    console.error('\ninterrupted by ' + signal + ': stopping' + (opt.keep ? '' : ' and restoring the project, please wait'));
};
// A signal that arrived during a synchronous call is handled only once the event loop runs again.
const interrupted = async () => { await new Promise((r) => setTimeout(r, 20)); return Boolean(manifest.interrupted); };

// One collection step. A step that fails is recorded and does not stop the others. After a signal only "always" steps run.
async function step(errors, name, fn, { always = false } = {}) {
    if (await interrupted() && !always) return null;
    try { return await fn(); } catch (e) { errors.push({ step: name, error: String(e.message ?? e).slice(0, 2000) }); console.error('not collected: ' + name); return null; }
}

async function round(stage, record, args, answers) {
    if (await interrupted()) return;
    const n = record.rounds.length + 1;
    const rel = 'stage-' + stage.n + '-' + stage.key + '/round-' + n;
    mkdirSync(join(dir, rel), { recursive: true });
    const r = { round: n, prompt: agent.prompt(stage.skill, args, install.mode), answers, startedAt: now(), stream: rel + '/stream.jsonl', stderr: rel + '/stderr.txt', sessions: [] };
    record.rounds.push(r);
    console.log('stage ' + stage.n + ' ' + stage.skill + ', round ' + n);
    Object.assign(r, await agent.invoke({
        prompt: r.prompt, cwd: root, stdoutFile: join(dir, r.stream), stderrFile: join(dir, r.stderr), model: opt.model,
        timeoutMs: stage.timeoutMin * 60_000, budgetUsd: Number(opt['budget-usd'] ?? stage.budgetUsd),
    }), { endedAt: now() });
    // An agent stopped from outside says nothing about the skill.
    if (await interrupted()) r.interrupted = true;
    await step(record.collectionErrors, 'session files of round ' + n, () => {
        const { saved, missing: lost, model } = agent.saveSessions(join(dir, r.stream), join(dir, rel, 'sessions'));
        manifest.model ??= model;
        r.sessions = saved.map((s) => ({ ...s, file: rel + '/sessions/' + s.file }));
        if (lost.length) throw new Error('not found: ' + lost.join(', '));
    });
}

// Answers the open questions like a user would, until the document is Ready or the rounds are used up. Run control only.
async function resume(stage, record) {
    while (record.rounds.length < MAX_ROUNDS && !manifest.interrupted) {
        const path = featureFiles(snapshot(root, ['specs'], ws).paths())[stage.resume];
        if (!path) return;
        const text = readFileSync(join(root, path), 'utf8');
        const questions = openQuestions(text);
        if (metaTable(text).Status === READY[stage.resume].status || !questions.length) return;
        const answers = questions.map((q) => ({ id: q.id, answer: q.answer }));
        await round(stage, record, path + ' Answers to the open questions: ' + answers.map((a) => a.id + ': ' + a.answer).join(', ') + '. Proposed ADRs: accept. ' + UNATTENDED, answers);
        await step(record.collectionErrors, 'document after round ' + record.rounds.length, () => {
            record.rounds.at(-1).document = save('stage-' + stage.n + '-' + stage.key + '/round-' + record.rounds.length + '/document.md', readFileSync(join(root, path)));
        });
    }
}

async function collectStage(stage, record, base, pluginsBefore) {
    const rel = 'stage-' + stage.n + '-' + stage.key;
    const errors = record.collectionErrors;
    await step(errors, 'file changes', () => {
        const clean = (list) => list.filter((p) => !JUNK.some((re) => re.test(p)));
        const d = base.diff();
        const changes = { added: clean(d.added), modified: clean(d.modified), deleted: clean(d.deleted) };
        record.changes = saveJson(rel + '/changes.json', changes);
        // after/: what the stage wrote, plus the feature documents and wiki indexes the checks compare against.
        const context = base.paths().filter((p) => p.startsWith('specs/' + FEATURE + '-') || /^docs\/project-wiki\/domains\/[^/]+\/index\.md$/.test(p));
        // Only files are copied: a link the run made is listed in the changes and not followed.
        const files = new Set(base.paths());
        for (const p of new Set([...changes.added, ...changes.modified, ...context].filter((x) => files.has(x)))) save(rel + '/after/' + p, readFileSync(join(root, p)));
        // before/: the originals of what the stage changed or removed.
        for (const p of [...changes.modified, ...changes.deleted]) if (base.original(p)) save(rel + '/before/' + p, base.original(p));
        const unreadable = base.unreadableNow();
        if (unreadable.length) throw new Error('not readable: ' + unreadable.join(', '));
    });
    await step(errors, 'wiki links', () => {
        const d = base.diff();
        const links = {};
        const files = new Set(base.paths());
        for (const page of [...d.added, ...d.modified].filter((p) => files.has(p) && p.startsWith('docs/project-wiki/') && p.endsWith('.md'))) {
            links[page] = [...readFileSync(join(root, page), 'utf8').matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)].map((m) => m[1])
                .filter((l) => !/^[a-z]+:/.test(l)).map((l) => ({ link: l, exists: existsSync(join(root, dirname(page), l)) }));
        }
        record.links = saveJson(rel + '/links.json', links);
    });
    if (stage.output !== 'plugin') return;
    if (await interrupted()) return;
    record.plugins = [];
    for (const d of addedPluginDirs(root, ws, pluginsBefore)) {
        const plugin = { dir: d };
        record.plugins.push(plugin);
        await step(errors, 'plugin state of ' + d, () => {
            plugin.name = pluginInfo(root, d).name;
            plugin.state = pluginState(root, plugin.name);
            if (!plugin.state) throw new Error('plugin:list does not report ' + plugin.name);
        });
        await step(errors, 'PHPUnit of ' + d, () => {
            const r = phpunit(root, d);
            Object.assign(plugin, { phpunitExitCode: r.code, phpunitOutput: save(rel + '/phpunit-' + d.split('/').pop() + '.txt', r.out) });
        });
    }
    await step(errors, 'product page', async () => {
        consoleCmd(root, ['cache:clear'], { allowFail: true });
        const page = await productPageHtml(root);
        if (!page) throw new Error('no product URL found');
        record.productPage = { url: page.url, status: page.status, html: save(rel + '/product-page.html', page.html) };
    });
}

const atStart = startState(root);
for (const signal of Object.keys(SIGNALS)) process.on(signal, onSignal);
// A closed terminal must not end the process before the restore.
for (const out of [process.stdout, process.stderr]) out.on('error', () => {});
try {
    for (const stage of stages) {
        if (await interrupted()) break;
        const record = { n: stage.n, key: stage.key, skill: stage.skill, startedAt: now(), rounds: [], collectionErrors: [] };
        manifest.stages.push(record);
        if (opt.stage && stage.needs.length) {
            await step(record.collectionErrors, 'frozen input', () => {
                if (!installFixture(root, join(SUITE, 'fixtures', FEATURE), stage)) throw new Error('no frozen input for stage ' + stage.n);
            });
        }
        if (await interrupted()) break;
        const paths = snapshot(root, ['specs'], ws).paths();
        const files = featureFiles(paths);
        const present = (k) => k === 'plugin' ? addedPluginDirs(root, ws, atStart.plugins).length > 0 : Boolean(files[k]);
        record.inputs = stage.needs.map((k) => ({ kind: k, present: present(k), path: files[k] ?? null }));
        const absent = record.inputs.filter((i) => !i.present).map((i) => i.kind);
        if (absent.length) { record.notStarted = 'missing input: ' + absent.join(', '); writeManifest(); console.log('stage ' + stage.n + ' not started, ' + record.notStarted); break; }

        const base = snapshot(root, WATCH, ws);
        const pluginsBefore = pluginDirs(root);
        await step(record.collectionErrors, 'agent run', async () => {
            await round(stage, record, stage.args(files, join(SUITE, 'fixtures/brief-free-shipping-note.md')), []);
            if (stage.resume) await resume(stage, record);
        });
        await collectStage(stage, record, base, pluginsBefore);
        record.endedAt = now();
        writeManifest();
    }
    const prd = featureFiles(snapshot(root, ['specs'], ws).paths()).prd;
    manifest.editor = await step(manifest.collectionErrors, 'specs editor', () => collectEditor({ root, skillsDir: install.skillsDir, outDir: dir, docRel: prd }));
    // A Ctrl-C kills the editor's commands too: what they returned then says nothing about the editor.
    if (await interrupted() && manifest.editor) manifest.editor = { ...manifest.editor, collected: false, reason: 'the collection was interrupted' };
} finally {
    if (!opt.keep) await step(manifest.collectionErrors, 'restore of the project', () => teardown(root, ws, atStart), { always: true });
    if (await interrupted()) process.exitCode = SIGNALS[manifest.interrupted.signal];
    manifest.endedAt = now();
    manifest.files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== 'manifest.json')
        .map((e) => relative(dir, join(e.parentPath, e.name))).sort();
    writeManifest();
    console.log('\nevidence collected: ' + dir + '\nnext: node analyze.mjs ' + relative(process.cwd(), dir));
}
