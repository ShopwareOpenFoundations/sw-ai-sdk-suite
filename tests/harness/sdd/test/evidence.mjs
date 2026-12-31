// Builds small synthetic evidence folders in the format collect.mjs writes. No shop, no agent, no money.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { KB, NOTE, SDD_SKILLS, STAGES, VERIFIERS } from '../lib/stages.mjs';

const jsonl = (events) => events.map((e) => JSON.stringify(e)).join('\n') + '\n';

export const PRD = 'specs/SDD-1-note.md';
export const SPEC = 'specs/SDD-1-note-spec.md';
export const REPORT = 'specs/SDD-1-note-verification.md';
const PAGE = 'docs/project-wiki/domains/shop/storefront/note.md';
const INDEX = 'docs/project-wiki/domains/shop/index.md';

const header = (status, confidence, extra = '') => '| | |\n| --- | --- |\n| **ID** | SDD-1 |\n| **Status** | ' + status + ' |\n| **Confidence** | ' + confidence + ' |\n' + extra;
const ACS = '- **AC-1** note shown\n- **AC-2** note translated\n';
const HEALTHY = {
    [PRD]: header('Ready for specification', '95%') + '## 1. Problem & Goal\n## 2. Scope\n## 3. Acceptance Criteria\n' + ACS,
    [SPEC]: header('Ready for implementation', '100%', '| **Source PRD** | ' + PRD + ' |\n') + ACS,
    [REPORT]: '| | |\n| --- | --- |\n| **Overall verdict** | fully verified |\n\n| AC-1 | pass |\n| AC-2 | pass |\n',
    [PAGE]: '---\nstatus: built\nspec: ' + SPEC + '\n---\n# Note\n',
    [INDEX]: '- [Note](storefront/note.md)\n',
    'custom/plugins/X/composer.json': '{}',
    'custom/plugins/X/tests/NoteTest.php': '// AC-1 AC-2',
};
const ADDED = {
    requirements: [PRD],
    solution: [SPEC],
    implementation: ['custom/plugins/X/composer.json', 'custom/plugins/X/tests/NoteTest.php', REPORT],
    verification: [REPORT],
    documentation: [PAGE, INDEX],
};
const AGENT_CALLS = {
    requirements: ['sw-product-manager'],
    solution: ['sw-shopware-architect'],
    implementation: ['sw-php-backend-developer'],
    verification: VERIFIERS.map(() => 'general-purpose'),
    documentation: [],
};
const SKILL_CALLS = { implementation: ['sw-verify-feature'], verification: VERIFIERS };

const skillRead = (name) => ({ type: 'CommandExecution', command: 'cat .agents/skills/' + name + '/SKILL.md', exit_code: 0, status: 'completed', aggregated_output: '---\nname: ' + name + '\n---\n' });

function subAgents(stage, fault) {
    if (stage.key !== 'verification') return AGENT_CALLS[stage.key].map((role) => ({ role, failed: fault.agent }));
    return (fault.verifiers ?? VERIFIERS.map((skill) => ({ skill }))).map((v) => ({ role: 'general-purpose', shows: 'both', ...v, failed: v.failed ?? fault.agent }));
}

// fault: skill, kb, agent -> true (the call fails); noResult (kb and agent calls have no result); noStream; noOutput;
// agentError (Codex: the sub-agent's turn ends with an error); errorResult, noEnd, exitCode, timedOut (how the run ends);
// cut: 'budget' | 'outage' (what stopped the run); rejected: a first sub-agent call with an unknown name, then the healthy ones;
// kbTool (instead of grep_docs), kbExtra (a second KB call that fails), kbStatus (Claude: status in the init event, null: not listed);
// agentErrorText (instead of a plain error); kbText (the text of the failed KB answer); noInit (Claude: no init event); background: { notification } (Claude: sub-agents
// launched in the background, without tool_use_result). interrupted: collect was stopped while this round ran. verifiers: one entry per sub-agent of stage 4, { skill, shows:
// 'own' | 'asked' | 'both', failed }. mode 'both': installer prompts, both kinds of skills in the session.
function claudeRound(stage, mode, fault) {
    const ns = mode === 'plugin' ? 'sw:' : '';
    const stream = [{ type: 'system', subtype: 'init', session_id: 's-' + stage.key, model: 'test-model', skills: mode === 'both' ? [...SDD_SKILLS, ...SDD_SKILLS.map((s) => 'sw:' + s)] : SDD_SKILLS.map((s) => ns + s), mcp_servers: fault.kbStatus === null ? [] : [{ name: KB, status: fault.kbStatus ?? 'connected' }] }];
    let n = 0;
    const call = (name, input, failed, result, meta, parent) => {
        const id = 'toolu_' + stage.n + '_' + (++n);
        stream.push({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id, name, input }] } });
        if (fault.noResult && name !== 'Skill') return id;
        stream.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: failed || undefined, content: failed ? '<tool_use_error>' + (fault.kbText ?? 'failed') + '</tool_use_error>' : result }] }, tool_use_result: meta });
        return id;
    };
    for (const s of SKILL_CALLS[stage.key] ?? []) call('Skill', { skill: ns + s }, fault.skill, 'Launching skill: ' + s, { success: !fault.skill });
    if (stage.kb || fault.kbTool) call('mcp__' + KB + '__' + (fault.kbTool ?? 'grep_docs'), { pattern: 'x' }, fault.kb, '{"files":[]}');
    if (fault.kbExtra) call('mcp__' + KB + '__read_doc', { path: 'x' }, true);
    if (fault.rejected) stream.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_rejected', name: 'Agent', input: { subagent_type: 'sw-unknown' } }] } },
        { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_rejected', is_error: true, content: "Agent type 'sw-unknown' not found. Available agents: general-purpose" }] } });
    for (const a of subAgents(stage, fault)) {
        const input = { subagent_type: a.role === 'general-purpose' ? a.role : ns + a.role };
        if (a.skill && a.shows !== 'own') input.prompt = 'invoke the Skill tool with skill ' + ns + a.skill;
        const bg = fault.background;
        const id = call('Agent', bg ? { ...input, run_in_background: true } : input, a.failed, bg ? 'Async agent launched successfully.' : 'done', bg ? undefined : { status: 'completed' });
        if (bg?.notification) stream.push({ type: 'system', subtype: 'task_notification', tool_use_id: id, status: bg.notification });
        if (a.skill && a.shows !== 'asked') call('Skill', { skill: ns + a.skill }, false, 'Launching skill: ' + a.skill, { success: true }, id);
    }
    if (fault.cut === 'budget') stream.push({ type: 'result', subtype: 'error_max_budget_usd', is_error: true, total_cost_usd: 3 });
    else if (fault.cut === 'outage') stream.push({ type: 'result', subtype: 'success', is_error: true, api_error_status: 529, result: 'API Error: 529 Overloaded' });
    else if (!fault.noEnd) stream.push({ type: 'result', subtype: fault.errorResult ? 'error_during_execution' : 'success', is_error: Boolean(fault.errorResult), result: 'done', total_cost_usd: 1 });
    // A failed slash command leaves the typed command in the transcript, but no skill instructions.
    const transcript = [{ type: 'user', message: { content: '<command-name>/' + ns + stage.skill + '</command-name>' } }];
    if (!fault.skill) transcript.push({ type: 'user', isMeta: true, message: { content: [{ type: 'text', text: 'Base directory for this skill: /x/skills/' + stage.skill + '\n\n# ' + stage.skill }] } });
    if (fault.noInit) stream.shift();
    return { stream, sessions: [{ name: 'main-0.jsonl', main: true, events: transcript }] };
}

function codexRound(stage, mode, fault) {
    const main = 'thread-' + stage.n;
    const stream = [{ type: 'thread.started', thread_id: main }];
    const sessions = [];
    let n = 0;
    const item = (it) => stream.push({ type: 'item.completed', item: { id: 'item_' + (++n), ...it } });
    const skillBlock = (name) => ({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<skill>\n<name>' + name + '</name>\n</skill>' }] } });
    const rollout = [{ type: 'session_meta', payload: { id: main } }, { type: 'turn_context', payload: { model: 'test-model' } }];
    if (!fault.skill) rollout.push(skillBlock(stage.skill));
    for (const s of SKILL_CALLS[stage.key] ?? []) {
        item({ type: 'command_execution', command: 'cat .agents/skills/' + s + '/SKILL.md', exit_code: fault.skill ? 1 : 0, status: fault.skill ? 'failed' : 'completed', aggregated_output: fault.skill ? 'cat: no such file' : '---\nname: ' + s + '\n---\n' });
    }
    if (stage.kb || fault.kbTool) {
        const call = { type: 'mcp_tool_call', server: KB, tool: fault.kbTool ?? 'grep_docs' };
        if (fault.noResult) stream.push({ type: 'item.started', item: { id: 'kb', ...call, status: 'in_progress' } });
        else item({ ...call, status: fault.kb ? 'failed' : 'completed', error: fault.kb ? { message: fault.kbText ?? 'no answer' } : null, result: { content: [] } });
    }
    if (fault.kbExtra) item({ type: 'mcp_tool_call', server: KB, tool: 'read_doc', status: 'failed', error: { message: 'failed' } });
    if (fault.rejected) rollout.push({ type: 'response_item', payload: { type: 'function_call_output', call_id: 'call_rejected', output: "unknown agent_type 'sw-unknown'" } });
    for (const [i, a] of subAgents(stage, fault).entries()) {
        const child = main + '-child-' + i;
        const prompt = a.skill && a.shows !== 'own' ? 'run the skill ' + a.skill : null;
        item({ type: 'collab_tool_call', tool: 'spawn_agent', status: a.failed ? 'failed' : 'completed', prompt, receiver_thread_ids: a.failed ? [] : [child], agents_states: {} });
        if (a.failed) continue;
        const events = [{ type: 'session_meta', payload: { id: child, agent_role: a.role } }];
        if (a.skill && a.shows !== 'asked') events.push({ type: 'event_msg', payload: { type: 'item_completed', thread_id: child, item: skillRead(a.skill) } });
        const end = fault.agentError ? { last_agent_message: null, error: { message: fault.agentErrorText ?? 'invalid request' } } : { last_agent_message: 'done' };
        if (!fault.noResult) events.push({ type: 'event_msg', payload: { type: 'task_complete', ...end } });
        sessions.push({ name: child + '.jsonl', thread: child, main: false, events });
    }
    item({ type: 'agent_message', text: 'done' });
    if (fault.cut) stream.push({ type: 'turn.failed', error: { message: 'stream disconnected before completion' } });
    else if (fault.errorResult) stream.push({ type: 'turn.failed', error: { message: 'failed' } });
    else if (!fault.noEnd) stream.push({ type: 'turn.completed', usage: { input_tokens: 10, output_tokens: 1 } });
    sessions.unshift({ name: main + '.jsonl', thread: main, main: true, events: rollout });
    return { stream, sessions };
}

// options: agent, mode, stages (keys), faults { <stage key>: fault }, docs { <path>: text }, phpunit, phpunitText (null: no output file), editor (false: not collected).
export function evidence(t, { agent = 'claude', mode = 'installer', stages = STAGES.map((s) => s.key), faults = {}, docs = {}, phpunit = 0, phpunitText = 'OK (1 test, 1 assertion)', editor = true, collectionErrors = [] } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'sdd-evidence-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const write = (rel, text) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); return rel; };
    const content = { ...HEALTHY, ...docs };
    const records = [];
    for (const stage of STAGES.filter((s) => stages.includes(s.key))) {
        const fault = faults[stage.key] ?? {};
        const rel = 'stage-' + stage.n + '-' + stage.key;
        const paths = { prd: PRD, spec: SPEC, verification: REPORT, plugin: null };
        const record = { n: stage.n, key: stage.key, skill: stage.skill, collectionErrors: [], inputs: stage.needs.map((kind) => ({ kind, present: true, path: paths[kind] })) };
        records.push(record);
        const round = (agent === 'claude' ? claudeRound : codexRound)(stage, mode, fault);
        const stream = rel + '/round-1/stream.jsonl';
        if (!fault.noStream) write(stream, jsonl(round.stream));
        record.rounds = [{ round: 1, answers: [], exitCode: 'exitCode' in fault ? fault.exitCode : 0, timedOut: Boolean(fault.timedOut), ...(fault.interrupted && { interrupted: true }), stream, sessions: round.sessions.map((s) => ({ file: write(rel + '/round-1/sessions/' + s.name, jsonl(s.events)), thread: s.thread, main: s.main })) }];
        const added = fault.noOutput ? [] : ADDED[stage.key];
        record.changes = write(rel + '/changes.json', JSON.stringify({ added, modified: [], deleted: [] }));
        // Like collect.mjs, after/ also holds the feature documents and wiki indexes that exist.
        for (const p of [...added, PRD, SPEC, REPORT, INDEX]) write(rel + '/after/' + p, content[p]);
        record.links = write(rel + '/links.json', '{"' + PAGE + '":[]}');
        if (stage.output === 'plugin') {
            record.plugins = [{ dir: 'custom/plugins/X', name: 'X', state: { installed: true, active: true }, phpunitExitCode: phpunit, phpunitOutput: rel + '/phpunit-X.txt' }];
            if (phpunitText !== null) write(record.plugins[0].phpunitOutput, phpunitText);
            record.productPage = { url: 'http://shop/x', status: 200, html: write(rel + '/product-page.html', '<p>' + NOTE[0] + '</p>') };
        }
    }
    let editorRecord = null;
    if (editor) {
        write('editor/page.html', '<title>Specs Editor</title>');
        write('editor/http.json', JSON.stringify({ page: { status: 200 }, session: { status: 200, body: JSON.stringify({ path: PRD }) } }));
        editorRecord = { collected: true, doc: PRD, startExitCode: 0, url: 'http://127.0.0.1:1/', http: 'editor/http.json', page: 'editor/page.html', output: 'editor/output.txt' };
    }
    write('manifest.json', JSON.stringify({
        evidenceFormat: 1, agent, scope: stages.length === STAGES.length ? 'chain' : 'stage', stagesRequested: stages, projectRoot: '/x/project', home: '/x',
        startedAt: '2026-01-02T03:04:05.000Z', endedAt: '2026-01-02T03:14:05.000Z', install: { mode: mode === 'both' ? 'installer' : mode, disagreements: [] }, stages: records, editor: editorRecord, collectionErrors,
        ...(Object.values(faults).some((f) => f.interrupted) && { interrupted: { signal: 'SIGINT' } }),
    }));
    return dir;
}
