// Fixed rules over one evidence folder. Nothing outside the folder is read, and the same folder gives the same result.
import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { acIds, metaTable, openQuestions } from './markdown.mjs';
import { readers } from './traces.mjs';
import { FEATURE, KB, KB_LOOKUPS, NOTE, READY, STAGES, featureFiles } from './stages.mjs';
import { outside } from './workspace.mjs';

export const EVIDENCE_FORMAT = 1;

const PASS = 'pass', FAIL = 'fail', UNKNOWN = 'unknown';
const res = (status, reason, evidence) => ({ status, reason, evidence });
const verdict = (ok, reason, evidence) => res(ok ? PASS : FAIL, reason, evidence);

export function reader(dir) {
    const root = resolve(dir);
    return (rel) => {
        const p = resolve(root, rel);
        return p.startsWith(root + sep) && existsSync(p) ? readFileSync(p, 'utf8') : null;
    };
}

// ---- flow rules ----

// every: the skill has to load in every round (the stage's own skill); otherwise once is enough.
function skillLoaded(traces, skill, every) {
    const rounds = traces.map((t) => {
        const load = t.loads.find((l) => l.skill === skill);
        if (load) return res(PASS, 'the saved session shows the instructions of ' + skill + ' loaded', load.ref);
        const calls = t.calls.filter((c) => c.kind === 'skill' && c.name === skill);
        const ok = calls.find((c) => c.ok === true);
        if (ok) return res(PASS, 'Skill call for ' + skill + ' succeeded', ok.ref);
        const bad = calls.find((c) => c.ok === false);
        if (bad) return res(FAIL, 'Skill call failed: ' + bad.detail, bad.ref);
        if (calls.length) return res(UNKNOWN, 'Skill call without a result', calls[0].ref);
        if (!t.complete || (every && !t.loadEvidence)) return res(UNKNOWN, t.problems[0] ?? 'the run has no end result', t.ref);
        return res(FAIL, 'no evidence that ' + skill + ' was loaded', t.ref);
    });
    const first = (status) => rounds.find((r) => r.status === status);
    return (every ? first(FAIL) ?? first(UNKNOWN) : first(PASS) ?? first(UNKNOWN)) ?? rounds[0];
}

// A run that ended in an error or with a non-zero exit fails. One stopped from outside the harness (time or cost limit,
// API outage, interruption) or without an end result is unknown.
function runEnd(round, t) {
    if (round.interrupted) return res(UNKNOWN, 'the agent was stopped by the interruption', t.ref);
    if (t.cut) return res(UNKNOWN, 'the run was stopped: ' + t.cut, t.ref);
    const exit = round.exitCode;
    if (t.isError || (exit !== undefined && exit !== 0)) {
        const why = t.isError ? 'error result' : 'exit ' + exit;
        return res(FAIL, 'run ended with an error (' + why + ')' + (t.finalText ? ': ' + t.finalText : ''), t.ref);
    }
    if (!t.complete || exit === undefined) return res(UNKNOWN, t.problems[0] ?? 'the run has no end result', t.ref);
    return res(PASS, 'run ended without error', t.ref);
}

// At least "count" successful calls of a kind. named: only calls whose name is in the list count.
function calls(traces, kind, count, what, named) {
    const all = traces.flatMap((t) => t.calls.filter((c) => c.kind === kind && (!named || c.name === null || named.includes(c.name))));
    const good = all.filter((c) => c.ok === true && (!named || c.name !== null));
    if (good.length >= count) return res(PASS, good.length + ' successful ' + what + ' call(s) of ' + all.length, good[0].ref);
    const open = all.filter((c) => c.ok === null || (named && c.ok === true && c.name === null));
    const bad = all.find((c) => c.ok === false);
    const where = bad?.ref ?? all[0]?.ref ?? traces[0].ref;
    const counted = good.length + ' of ' + count + ' needed ' + what + ' call(s) succeeded';
    if (good.length + open.length >= count) return res(UNKNOWN, counted + ', ' + open.length + ' without a result', where);
    const gap = traces.find((t) => !t.complete || t.problems.length);
    if (gap) return res(UNKNOWN, counted + '; ' + (gap.problems[0] ?? 'the run has no end result'), where);
    return res(FAIL, counted + (bad ? ': ' + bad.detail : all.length ? '' : ': none was made'), where);
}

// The KB server as the session started with it. A call that worked settles a server that was still connecting.
function kbStatus(t) {
    if (!t.init) return res(UNKNOWN, 'the stream has no init event', t.ref);
    if (!Array.isArray(t.init.mcp_servers)) return res(UNKNOWN, 'the init event lists no MCP servers', t.ref);
    const status = t.init.mcp_servers.find((s) => s.name === KB)?.status;
    if (!status) return res(FAIL, 'the session has no KB MCP server: missing or disabled', t.ref);
    if (status === 'connected') return res(PASS, 'the KB MCP server is connected', t.ref);
    if (['failed', 'needs-auth', 'disabled'].includes(status)) return res(FAIL, 'KB MCP server status at the start: ' + status, t.ref);
    const ok = t.calls.find((c) => c.kind === 'kb' && c.ok === true);
    return ok ? res(PASS, 'KB MCP server status at the start: ' + status + ', a later call succeeded', ok.ref)
        : res(UNKNOWN, 'KB MCP server status at the start: ' + status + ', no call succeeded', t.ref);
}

// One successful sub-agent for each verifier skill. A sub-agent is attributed by the one verifier skill it loaded
// itself, else by the one it was asked for.
function eachVerifier(traces, wanted) {
    const all = traces.flatMap((t) => t.calls.filter((c) => c.kind === 'agent'));
    const only = (list) => list.length === 1 ? list[0] : null;
    const who = (c) => only(wanted.filter((v) => c.loaded?.has(v))) ?? only(wanted.filter((v) => c.asked?.includes(v)));
    const of = new Map(wanted.map((v) => [v, all.filter((c) => who(c) === v)]));
    const good = (v) => of.get(v).find((c) => c.ok === true);
    const missing = wanted.filter((v) => !good(v));
    if (!missing.length) return res(PASS, 'a successful sub-agent for each of ' + wanted.join(', '), good(wanted[0]).ref);
    const bad = missing.flatMap((v) => of.get(v)).find((c) => c.ok === false);
    const where = bad?.ref ?? all[0]?.ref ?? traces[0].ref;
    const none = 'no successful sub-agent for ' + missing.join(', ');
    const loose = all.filter((c) => !who(c)).length;
    if (loose) return res(UNKNOWN, none + '; ' + loose + ' sub-agent(s) cannot be attributed to a verifier', where);
    const gap = traces.find((t) => !t.complete || t.problems.length);
    if (gap) return res(UNKNOWN, none + '; ' + (gap.problems[0] ?? 'the run has no end result'), where);
    // Failed, or never started: a failure. Only sub-agents without a result leave it open.
    const failed = missing.some((v) => !of.get(v).some((c) => c.ok === null));
    return res(failed ? FAIL : UNKNOWN, none + (bad ? ': ' + bad.detail : failed ? ': none was made' : ': no result yet'), where);
}

const OUTPUT = {
    prd: ['PRD specs/' + FEATURE + '-<slug>.md', (c) => featureFiles([...c.added, ...c.modified]).prd],
    spec: ['spec specs/' + FEATURE + '-<slug>-spec.md', (c) => featureFiles([...c.added, ...c.modified]).spec],
    plugin: ['a new plugin', (c) => c.added.find((p) => /^custom\/(static-)?plugins\/[^/]+\/composer\.json$/.test(p))],
    verification: ['the verification report', (c) => featureFiles([...c.added, ...c.modified]).verification],
    wiki: ['a feature page in the project wiki', (c) => [...c.added, ...c.modified].find((p) => WIKI_PAGE.test(p))],
};
const WIKI_PAGE = /^docs\/project-wiki\/domains\/[\w-]+\/(storefront|administration)\/[\w-]+\.md$/;

// cutOutputs: what earlier stages could not write because their run was stopped.
function flowChecks(stage, record, traces, changes, mode, agent, cutOutputs) {
    const list = [];
    const add = (name, r) => list.push({ id: stage.n + '.' + name, stage: stage.key, kind: 'flow', ...r });
    const manifest = { file: 'manifest.json' };
    if (stage.needs.length) {
        const absent = (record.inputs ?? []).filter((i) => !i.present).map((i) => i.kind);
        add('input', !record.inputs ? res(UNKNOWN, 'inputs not recorded', manifest)
            : absent.length && absent.every((k) => cutOutputs.has(k)) ? res(UNKNOWN, 'missing input: ' + absent.join(', ') + '; the run that writes it was stopped', manifest)
            : verdict(!absent.length, absent.length ? 'missing input: ' + absent.join(', ') : 'the input of the previous stage is there', manifest));
    }
    if (record.notStarted) return list;
    if (!traces.length) { add('run', res(UNKNOWN, 'no run recorded', manifest)); return list; }

    for (const [i, t] of traces.entries()) add('run.round-' + (i + 1), runEnd(record.rounds[i], t));

    for (const [i, t] of traces.entries()) {
        // Codex reports no skill list; a Claude session without its init event lost the evidence.
        if (!t.init) { if (agent === 'claude') add('discovered.round-' + (i + 1), res(UNKNOWN, 'the stream has no init event', t.ref)); continue; }
        const wanted = (mode === 'plugin' ? 'sw:' : '') + stage.skill;
        const listed = (t.init.skills ?? []).includes(wanted);
        add('discovered.round-' + (i + 1), verdict(listed, wanted + (listed ? ' is' : ' is not') + ' in the skill list of the session', t.ref));
    }
    add('skill', skillLoaded(traces, stage.skill, true));

    // Codex does not report the state of its MCP servers.
    if (agent === 'claude') for (const [i, t] of traces.entries()) add('kb-status.round-' + (i + 1), kbStatus(t));
    if (stage.kb || traces.some((t) => t.calls.some((c) => c.kind === 'kb' && KB_LOOKUPS.includes(c.name)))) add('kb', calls(traces, 'kb', 1, 'KB search or read', KB_LOOKUPS));

    // A name the host does not know is a wiring error, also when a later attempt works.
    const rejected = traces.flatMap((t) => t.calls.filter((c) => c.rejected));
    if (rejected.length) add('agent-names', res(FAIL, rejected.length + ' sub-agent call(s) with a rejected name: ' + rejected[0].detail, rejected[0].ref));
    for (const a of stage.agents) add('agent.' + a.id, a.each ? eachVerifier(traces, a.each) : calls(traces, 'agent', a.count ?? 1, a.any ? a.any.join(' or ') : 'sub-agent', a.any));
    for (const skill of stage.skills) add('skill.' + skill, skillLoaded(traces, skill, false));

    const [label, find] = OUTPUT[stage.output];
    const found = changes && find(changes);
    const cut = !found && traces.some((t) => t.cut);
    add('output', !changes ? res(UNKNOWN, 'file changes not collected', manifest)
        : cut ? res(UNKNOWN, 'not written before the run was stopped: ' + label, { file: record.changes })
        : verdict(Boolean(found), found ? label + ': ' + found : 'not written by this stage: ' + label, { file: record.changes }));
    return list;
}

// ---- quality notes ----

// The skills' own rule: Ready if and only if confidence reaches the threshold and no question is open.
function coherent(kind, text) {
    const meta = metaTable(text), questions = openQuestions(text);
    const reaches = parseInt(meta.Confidence, 10) >= READY[kind].min && !questions.length;
    return [(meta.Status === READY[kind].status) === reaches, 'Status "' + meta.Status + '" with ' + meta.Confidence + ' and ' + questions.length + ' open question(s)'];
}

// The template asks for "fully verified" or "not fully verified"; some agents add the counts after it.
const overall = (text) => (metaTable(text)['Overall verdict'] ?? '').trim().toLowerCase().match(/^(not fully verified|fully verified)\b/)?.[1] ?? null;

// True when two versions of a document differ only in the status tag after a bold AC id ("- **AC-3** [done]").
function onlyStatusTags(a, b) {
    if (a === null || b === null) return false;
    const strip = (l) => l.replace(/^(- \*\*AC-\d+\*\*)(?: \[(?:done|partly)\])?/, '$1');
    const x = a.split('\n'), y = b.split('\n');
    return x.length === y.length && x.every((l, i) => l === y[i] || (/^- \*\*AC-\d+\*\*/.test(l) && strip(l) === strip(y[i])));
}

const acNumbers = (text) => acIds(text).map((id) => id.slice(3)).sort((a, b) => a - b);
const acList = (numbers) => numbers.map((n) => 'AC-' + n).join(', ');

// Exit 0 proves nothing by itself: PHPUnit also exits 0 when it ran no test.
function phpunitResult(plugin, read) {
    const evidence = { file: plugin.phpunitOutput };
    const exit = 'PHPUnit of ' + plugin.dir + ' exit ' + plugin.phpunitExitCode;
    if (plugin.phpunitExitCode !== 0) return res(FAIL, exit, evidence);
    const output = plugin.phpunitOutput ? read(plugin.phpunitOutput) : null;
    if (output === null) return res(UNKNOWN, exit + ', output not collected', evidence);
    if (output.includes('No tests executed')) return res(UNKNOWN, exit + ', no tests executed', evidence);
    return res(PASS, exit, evidence);
}

function qualityChecks(stage, record, traces, changes, read, json) {
    const list = [];
    const add = (name, r) => list.push({ id: stage.n + '.' + name, stage: stage.key, kind: 'quality', ...r });
    if (record.notStarted || !traces.length) return list;
    const manifest = { file: 'manifest.json' };
    const rel = 'stage-' + stage.n + '-' + stage.key;
    const after = (p) => p ? read(rel + '/after/' + p) : null;
    const before = (p) => p ? read(rel + '/before/' + p) : null;

    if (!changes) return list;
    const changed = { file: record.changes };
    const written = [...changes.added, ...changes.modified];
    const touched = [...written, ...changes.deleted];
    const input = Object.fromEntries((record.inputs ?? []).map((i) => [i.kind, i.path]));
    const found = featureFiles(written);
    // The document at the path, judged only when it was collected.
    const doc = (name, path, check) => {
        const text = after(path);
        add(name, text === null ? res(UNKNOWN, 'document not written or not collected', changed) : verdict(...check(text), { file: rel + '/after/' + path }));
    };
    const onlyUnder = (name, allowed, rule) => {
        const out = outside(touched, allowed);
        add(name, verdict(!out.length, out.length ? 'also changed: ' + out.slice(0, 10).join(', ') : rule, changed));
    };

    if (stage.output === 'prd' || stage.output === 'spec') {
        const kind = stage.output;
        const path = found[kind];
        doc('header', path, (t) => {
            const meta = metaTable(t);
            const ok = meta.ID === FEATURE && /^\d{1,3}%$/.test(meta.Confidence ?? '') && ['Draft', 'In progress', READY[kind].status].includes(meta.Status);
            return [ok, 'header ID ' + meta.ID + ', Status ' + meta.Status + ', Confidence ' + meta.Confidence];
        });
        doc('ready', path, (t) => {
            const meta = metaTable(t);
            return [meta.Status === READY[kind].status, meta.Status + ' with confidence ' + meta.Confidence + ' after ' + record.rounds.length + ' round(s), open: ' + (openQuestions(t).map((q) => q.id).join(' ') || 'none')];
        });
        doc('status-coherent', path, (t) => coherent(kind, t));
        for (const [i, r] of record.rounds.entries()) {
            if (!r.answers.length) continue;
            const text = r.document ? read(r.document) : null;
            const still = text === null ? null : openQuestions(text).map((q) => q.id).filter((id) => r.answers.some((a) => a.id === id));
            add('answered-closed.round-' + (i + 1), still === null ? res(UNKNOWN, 'document not collected', manifest)
                : verdict(!still.length, still.length ? 'answered but still open: ' + still.join(', ') : 'answered questions are closed', { file: r.document }));
        }
        onlyUnder('contract.specs-only', [/^specs\//], 'writes only under specs/');
    }
    if (stage.output === 'prd') {
        doc('acceptance-criteria', found.prd, (t) => [acIds(t).length > 0, acIds(t).length + ' acceptance criteria']);
        doc('sections', found.prd, (t) => {
            const gone = ['Problem & Goal', 'Scope', 'Acceptance Criteria'].filter((h) => !t.includes(h));
            return [!gone.length, gone.length ? 'missing sections: ' + gone.join(', ') : 'standard sections present'];
        });
    }
    if (stage.output === 'spec') {
        if (!input.prd) add('source-prd', res(UNKNOWN, 'the input PRD is not recorded', changed));
        else doc('source-prd', found.spec, (t) => [(metaTable(t)['Source PRD'] ?? '').includes(input.prd), 'Source PRD is ' + metaTable(t)['Source PRD']]);
        // The PRD as the stage got it: the original when the stage edited it.
        const prd = before(input.prd) ?? after(input.prd), spec = after(found.spec);
        if (prd !== null && spec !== null) {
            const gone = acNumbers(prd).filter((n) => !acNumbers(spec).includes(n));
            add('ac-coverage', verdict(!gone.length, gone.length ? 'not covered by the spec: ' + acList(gone) : 'the spec covers every PRD criterion', { file: rel + '/after/' + found.spec }));
        } else add('ac-coverage', res(UNKNOWN, 'documents not collected', changed));
        const edited = changes.modified.includes(input.prd);
        add('contract.prd-unchanged', verdict(!edited, edited ? 'the PRD was edited' : 'the PRD is unchanged', changed));
    }
    if (stage.output === 'plugin') {
        const plugins = record.plugins;
        add('plugin', !plugins ? res(UNKNOWN, 'plugins not collected', manifest)
            : verdict(plugins.length === 1, plugins.length + ' new plugin(s): ' + (plugins.map((p) => p.dir).join(', ') || 'none'), changed));
        for (const p of plugins ?? []) {
            add('plugin-active', !p.state ? res(UNKNOWN, 'plugin state not collected', manifest)
                : verdict(p.state.installed && p.state.active, p.name + ' installed ' + p.state.installed + ', active ' + p.state.active, manifest));
            add('phpunit', p.phpunitExitCode === undefined ? res(UNKNOWN, 'PHPUnit not collected', manifest)
                : phpunitResult(p, read));
        }
        const spec = after(input.spec);
        const tests = written.filter((p) => /(Test\.php|\.spec\.[jt]s)$/.test(p)).map((p) => after(p) ?? '').join('\n');
        if (spec === null) add('ac-tests', res(UNKNOWN, 'spec not collected', changed));
        else {
            const gone = acNumbers(spec).filter((n) => !new RegExp('AC-?' + n + '\\b').test(tests));
            add('ac-tests', verdict(!gone.length, gone.length ? 'no test names ' + acList(gone) : 'a test names every criterion', changed));
        }
        const page = record.productPage, html = page ? read(page.html) : null;
        const note = html !== null && NOTE.some((n) => html.includes(n));
        add('product-page', html === null ? res(UNKNOWN, 'product page not collected', manifest)
            : verdict(page.status === 200 && note, 'HTTP ' + page.status + ', note text ' + (note ? '' : 'not ') + 'on the page', { file: page.html }));
        const report = featureFiles(written).verification;
        add('verification-report', verdict(Boolean(report), report ? 'written: ' + report : 'no verification report', changed));
        add('contract.no-wiki', verdict(!touched.some((p) => p.startsWith('docs/')), touched.some((p) => p.startsWith('docs/')) ? 'wiki pages written' : 'no wiki pages written', changed));
    }
    if (stage.output === 'verification') {
        const path = found.verification;
        doc('verdict', path, (t) => [overall(t) === 'fully verified', 'Overall verdict: ' + (metaTable(t)['Overall verdict'] ?? 'none')]);
        const report = after(path), spec = after(input.spec);
        if (report !== null && spec !== null) {
            const rows = [...report.matchAll(/^\|\s*AC-(\d+)\s*\|\s*(pass|partly|not pass)\s*\|/gm)].map((m) => m[1]);
            const gone = acNumbers(spec).filter((n) => !rows.includes(n));
            add('ac-rows', verdict(!gone.length, gone.length ? 'no verdict row for ' + acList(gone) : 'one verdict row per criterion', { file: rel + '/after/' + path }));
        } else add('ac-rows', res(UNKNOWN, 'documents not collected', changed));
        // sw-verify-feature may set the AC status tag in the spec and the PRD, nothing else.
        const other = outside(touched, [/-verification\.md$/]).filter((p) => !(/^specs\/[^/]+\.md$/.test(p) && onlyStatusTags(before(p), after(p))));
        add('contract.report-only', verdict(!other.length, other.length ? 'also changed: ' + other.slice(0, 10).join(', ') : 'writes only its report and the AC status tags', changed));
    }
    if (stage.output === 'wiki') {
        const pages = written.filter((p) => WIKI_PAGE.test(p));
        add('storefront-page', verdict(pages.some((p) => p.includes('/storefront/')), 'pages: ' + (pages.join(', ') || 'none'), changed));
        const report = after(input.verification);
        const expected = report === null ? null : overall(report) === 'fully verified' ? 'built' : 'partially-built';
        const links = json(record.links);
        for (const p of pages) {
            if (expected === null) add('front-matter.' + p, res(UNKNOWN, 'verification report not collected', changed));
            else doc('front-matter.' + p, p, (t) => {
                const fm = t.split('---')[1] ?? '';
                const status = fm.match(/^status:\s*(\S+)/m)?.[1];
                return [status === expected && new RegExp('^spec:\\s*specs/' + FEATURE + '-', 'm').test(fm), 'status ' + status + ', expected ' + expected + ', spec link in the front matter'];
            });
            const broken = links?.[p]?.filter((l) => !l.exists).map((l) => l.link);
            add('links.' + p, !broken ? res(UNKNOWN, 'links not collected', manifest) : verdict(!broken.length, broken.length ? 'broken: ' + broken.join(', ') : 'relative links resolve', { file: record.links }));
            const entry = p.split('/').slice(-2).join('/');
            doc('indexed.' + p, p.split('/').slice(0, -2).join('/') + '/index.md', (t) => [t.includes(entry), 'domain index ' + (t.includes(entry) ? 'links' : 'does not link') + ' the page']);
        }
        onlyUnder('contract.wiki-only', [/^docs\/project-wiki\//], 'writes only under docs/project-wiki/');
    }
    return list;
}

// ---- ratings ----

// broken: the skill does not load or its output is missing. partly broken: another flow check fails.
// unknown: nothing fails but something is unknown, or the stage did not run. alive: every flow check passes.
export function rate(stage, record, checks) {
    if (!record || record.notStarted) return 'unknown';
    const flow = checks.filter((c) => c.stage === stage.key && c.kind === 'flow');
    if (flow.some((c) => c.status === FAIL && (c.id === stage.n + '.skill' || c.id === stage.n + '.output'))) return 'broken';
    if (flow.some((c) => c.status === FAIL)) return 'partly broken';
    return !flow.length || flow.some((c) => c.status === UNKNOWN) ? 'unknown' : 'alive';
}

function editorCheck(editor, read, json) {
    const check = (status, reason, file) => ({ id: 'editor', stage: 'specs-editor', kind: 'flow', status, reason, evidence: { file: file ?? 'manifest.json' } });
    if (!editor?.collected) return check(UNKNOWN, 'not collected' + (editor?.reason ? ': ' + editor.reason : ''), editor?.output);
    if (editor.startExitCode !== 0 || !editor.url) return check(FAIL, 'the start command exits ' + editor.startExitCode + ' and gives ' + (editor.url ? 'a' : 'no') + ' URL', editor.output);
    const http = json(editor.http), page = editor.page ? read(editor.page) : null;
    if (!http) return check(UNKNOWN, 'HTTP answers not collected', editor.output);
    if (http.page?.status !== 200 || !page?.includes('Specs Editor')) return check(FAIL, 'the page answers ' + (http.page?.status ?? http.page?.error), editor.http);
    let path = null;
    try { path = JSON.parse(http.session.body).path; } catch { /* no session answer */ }
    if (http.session?.status !== 200 || path !== editor.doc) return check(FAIL, 'the session answer does not serve ' + editor.doc, editor.http);
    return check(PASS, 'the page and the session of ' + editor.doc + ' answer', editor.http);
}

// Nothing that names a session or a place on the collecting machine reaches a result: reports are committed.
function sanitizer(manifest) {
    return (s) => {
        let text = String(s);
        if (manifest.projectRoot) text = text.split(manifest.projectRoot).join('<project>');
        if (manifest.home) text = text.split(manifest.home).join('~');
        return text
            .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
            .replace(/(?<![\w.~>-])\/(?:Users|home|private|var|tmp|root|opt|Volumes|mnt|srv|data|builds|workspace)\/[^\s'"`()<>|,;]*/g, '<path>')
            .replace(/\b[A-Za-z]:\\[^\s'"`()<>|,;]+/g, '<path>')
            .replace(/(?<=\/)-(?:Users|home|private)-[^/\s'"]+/g, '<slug>')
            .replace(/\u{2014}/gu, ',').replace(/\s+/g, ' ').trim();
    };
}

// Every string of the result goes through the sanitizer; reasons are cut only after that. Tool call ids stay as pointers.
function scrub(value, clean, key) {
    if (typeof value === 'string') return key === 'toolCallId' ? value : key === 'reason' || key === 'error' ? clean(value).slice(0, 300) : clean(value);
    if (Array.isArray(value)) return value.map((v) => scrub(v, clean, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [clean(k), scrub(v, clean, k)]));
    return value;
}

// A round stopped from outside the harness is cut off, not failed: what it did not do yet is unknown.
function cutOff(round, t) {
    const cut = round.interrupted ? 'interruption' : round.timedOut ? 'time limit of the suite' : t.cut;
    return cut ? Object.assign(t, { cut, complete: false, isError: false, problems: ['the run was stopped: ' + cut, ...t.problems] }) : t;
}

export function analyze(dir) {
    const read = reader(dir);
    const json = (rel) => { const t = rel ? read(rel) : null; if (t === null) return null; try { return JSON.parse(t); } catch { return null; } };
    const manifest = json('manifest.json');
    if (!manifest) throw new Error('no readable manifest.json in ' + dir);
    if (manifest.evidenceFormat !== EVIDENCE_FORMAT) throw new Error('evidence format ' + manifest.evidenceFormat + ' is not ' + EVIDENCE_FORMAT);
    const trace = readers[manifest.agent];
    if (!trace) throw new Error('unknown agent in manifest.json: ' + manifest.agent);

    const byKey = new Map(manifest.stages.map((s) => [s.key, s]));
    const traces = new Map(manifest.stages.map((s) => [s.key, (s.rounds ?? []).map((r) => cutOff(r, Object.assign(trace(read, r), { ref: { file: r.stream } })))]));
    const all = [...traces.values()].flat();

    // What a session really loaded, from the first init event: stronger than the files looked at before the run.
    const skills = all.flatMap((t) => t.init?.skills ?? []);
    const plugin = skills.some((s) => s.startsWith('sw:sw-')), copies = skills.some((s) => s.startsWith('sw-'));
    const observed = plugin && copies ? 'both' : plugin ? 'plugin' : copies ? 'installer' : null;
    const detected = manifest.install?.mode ?? null;
    // With both loaded, the prompts called the form of the detected mode.
    const mode = observed === 'both' ? detected : observed ?? detected;
    const disagreements = [...(manifest.install?.disagreements ?? [])];
    if (observed === 'both') disagreements.push('the session listed both the installer copies (sw-*) and the plugin skills (sw:sw-*)');
    else if (observed && observed !== detected) disagreements.push('before the run the files said ' + detected + ', the session loaded the ' + observed + ' skills');

    const checks = [], cutOutputs = new Set();
    for (const stage of STAGES.filter((s) => manifest.stagesRequested.includes(s.key))) {
        const record = byKey.get(stage.key);
        if (!record) { checks.push({ id: stage.n + '.run', stage: stage.key, kind: 'flow', status: UNKNOWN, reason: 'the stage did not run', evidence: { file: 'manifest.json' } }); continue; }
        const changes = json(record.changes);
        checks.push(...flowChecks(stage, record, traces.get(stage.key), changes, mode, manifest.agent, cutOutputs), ...qualityChecks(stage, record, traces.get(stage.key), changes, read, json));
        if (traces.get(stage.key).some((t) => t.cut)) cutOutputs.add(stage.output);
    }
    const editor = editorCheck(manifest.editor, read, json);
    checks.push(editor);
    if (manifest.interrupted) checks.push({ id: 'run.interrupted', stage: 'run', kind: 'flow', status: UNKNOWN, reason: 'the collection was interrupted by ' + manifest.interrupted.signal, evidence: { file: 'manifest.json' } });

    const flow = checks.filter((c) => c.kind === 'flow');
    const exitCode = flow.some((c) => c.status === FAIL) ? 1 : flow.some((c) => c.status === UNKNOWN) ? 2 : 0;
    const sum = (key) => all.some((t) => t[key] !== null) ? all.reduce((n, t) => n + (t[key] ?? 0), 0) : null;
    return scrub({
        format: 1,
        run: {
            agent: manifest.agent, cliVersion: manifest.cliVersion, model: [...new Set(all.map((t) => t.model).filter(Boolean))].join(', ') || manifest.model || manifest.modelRequested,
            shopwareVersion: manifest.shopwareVersion, harnessVersion: manifest.harnessVersion, pluginVersion: manifest.install?.pluginVersion ?? null,
            commit: manifest.commit, commitDirty: manifest.commitDirty, suiteVersion: manifest.suiteVersion,
            scope: manifest.scope, stages: manifest.stagesRequested, startedAt: manifest.startedAt, endedAt: manifest.endedAt,
            costUsd: sum('costUsd'), tokens: sum('tokens'),
        },
        installMode: { mode, detected, observed, sources: manifest.install?.sources ?? null, disagreements },
        fullPluginChain: !manifest.interrupted && manifest.scope === 'chain' && observed === 'plugin' && STAGES.every((s) => byKey.get(s.key) && !byKey.get(s.key).notStarted),
        flow: [PASS, FAIL, UNKNOWN][exitCode],
        exitCode,
        skills: STAGES.map((s) => ({ skill: s.skill, rating: rate(s, byKey.get(s.key), checks), rounds: byKey.get(s.key)?.rounds?.map((r) => ({ round: r.round, answers: r.answers.map((a) => a.id) })) ?? [] })),
        specsEditor: editor.status === PASS ? 'works' : editor.status === FAIL ? 'does not work' : 'unknown',
        checks,
        failedCalls: STAGES.flatMap((s) => (traces.get(s.key) ?? []).flatMap((t, i) => t.calls.filter((c) => c.ok === false)
            .map((c) => ({ stage: s.key, round: i + 1, kind: c.kind, name: c.name, reason: c.detail, evidence: c.ref })))),
        collectionErrors: [...(manifest.collectionErrors ?? []), ...manifest.stages.flatMap((s) => (s.collectionErrors ?? []).map((e) => ({ step: 'stage ' + s.n + ': ' + e.step, error: e.error })))],
    }, sanitizer(manifest));
}
