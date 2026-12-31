// Reads the saved streams and session files of one run round into one shape. Pure reading: no verdicts.
//
// { complete, init, calls: [{ kind: 'skill'|'kb'|'agent', name, ok: true|false|null, detail, ref }],
//   loads: [{ skill, ref }], loadEvidence, model, costUsd, tokens, isError, cut, finalText, problems: [] }
//
// ok is true only when the call's own result shows it worked, false when it shows a failure, null when there is no result.
// An agent call also has rejected: true when the host does not know the sub-agent name.
// cut says what stopped the run from outside the harness (cost limit, API outage), else null.
// ref points at the evidence: { file, line, toolCallId }.
import { KB } from './stages.mjs';

const KB_TOOL = 'mcp__' + KB + '__';
// Skill and sub-agent names of the plugin sw carry its namespace; no other namespace counts.
export const bare = (name) => String(name ?? '').replace(/^sw:/, '');

// The JSON lines of an evidence file, each with its line number. null when the file is not there.
function lines(read, file) {
    const text = file ? read(file) : null;
    if (text === null) return null;
    return text.split('\n').map((l, i) => { if (!l.startsWith('{')) return null; try { return { e: JSON.parse(l), line: i + 1 }; } catch { return null; } }).filter(Boolean);
}

const textOf = (content) => typeof content === 'string' ? content : (content ?? []).map((c) => c.text ?? '').join('\n');

// An error reported inside a result that is not flagged as one.
function errorInContent(text) {
    const t = text.trim();
    if (/^(<tool_use_error>|Error:|MCP error|Invalid input|API Error)/.test(t)) return true;
    if (!t.startsWith('{')) return false;
    try { const j = JSON.parse(t); return Boolean(j.isError || j.is_error || j.error); } catch { return false; }
}

// The API did not answer or its usage limit was reached. Only error texts are matched against this.
const OUTAGE = /API Error: (?:429|5\d\d)\b|API Error:.*(?:connection|timed out|overloaded)|overloaded_error|stream disconnected|exceeded retry limit|hit your usage limit|model is at capacity|unexpected status (?:429|5\d\d)\b|error sending request/i;
const outage = (text) => OUTAGE.test(text) ? 'API outage or usage limit: ' + text : null;
const REJECTED = /Agent type '[^']*' not found|unknown agent_type|agent type is currently not available/;

const empty = () => ({ complete: false, init: null, calls: [], loads: [], loadEvidence: false, model: null, costUsd: null, tokens: null, isError: false, cut: null, finalText: '', problems: [] });

export function readClaude(read, round) {
    const out = empty();
    const stream = lines(read, round.stream);
    if (!stream?.length) { out.problems.push('stream missing or empty: ' + round.stream); return out; }
    const calls = new Map();
    const notifications = new Map();
    for (const { e, line } of stream) {
        if (e.type === 'system' && e.subtype === 'init') out.init ??= e;
        if (e.type === 'system' && e.subtype === 'task_notification' && e.tool_use_id) notifications.set(e.tool_use_id, { status: e.status, line });
        if (e.type === 'result') {
            out.complete = true;
            out.isError = Boolean(e.is_error) || String(e.subtype).startsWith('error');
            out.finalText = e.result ?? e.subtype ?? '';
            out.costUsd = e.total_cost_usd ?? out.costUsd;
            out.cut = !out.isError ? null : e.subtype === 'error_max_budget_usd' ? 'cost limit of the suite'
                : e.api_error_status === 429 || e.api_error_status >= 500 ? 'API outage or usage limit: ' + out.finalText : outage(out.finalText);
        }
        const content = Array.isArray(e.message?.content) ? e.message.content : [];
        for (const c of content) {
            if (e.type === 'assistant' && c.type === 'tool_use') {
                let kind = null, name = null;
                if (c.name === 'Skill') { kind = 'skill'; name = bare(c.input?.skill); }
                else if (c.name === 'Agent' || c.name === 'Task') { kind = 'agent'; name = bare(c.input?.subagent_type ?? 'general-purpose'); }
                else if (c.name.startsWith(KB_TOOL)) { kind = 'kb'; name = c.name.slice(KB_TOOL.length); }
                if (kind) calls.set(c.id, { kind, name, ok: null, detail: 'no tool_result', ref: { file: round.stream, line, toolCallId: c.id } });
                // What tells sub-agents apart: what they were asked, and the skills they called themselves.
                if (kind === 'agent') Object.assign(calls.get(c.id), { asked: String(c.input?.prompt ?? '') + ' ' + String(c.input?.description ?? ''), loaded: new Set(), background: c.input?.run_in_background === true });
                if (kind === 'skill') calls.get(e.parent_tool_use_id)?.loaded?.add(name);
            }
            if (e.type === 'user' && c.type === 'tool_result' && calls.has(c.tool_use_id)) {
                const call = calls.get(c.tool_use_id);
                const text = textOf(c.content);
                const meta = e.tool_use_result;
                const failed = c.is_error === true
                    || (call.kind === 'skill' && (meta?.success === false || text.startsWith('<tool_use_error>')))
                    || (call.kind !== 'skill' && errorInContent(text));
                call.ok = !failed;
                call.detail = failed ? text : 'ok';
                if (failed && call.kind === 'agent') {
                    call.rejected = REJECTED.test(text);
                    // Stopped by the API: that says nothing about the sub-agent.
                    if (!call.rejected && outage(text)) { call.ok = null; call.detail = outage(text); }
                }
                // A background launch only says that the sub-agent started.
                const launched = meta?.status ? meta.status !== 'completed' : call.background || text.startsWith('Async agent launched');
                if (!failed && call.kind === 'agent' && launched) { call.ok = null; call.detail = meta?.status ?? 'launched in the background'; call.pending = true; }
            }
        }
    }
    // The task notification says how a sub-agent ended: it decides over a launch result, and a failed one over any result.
    for (const [id, call] of calls) {
        const n = notifications.get(id);
        if (!n || call.kind !== 'agent' || (n.status === 'completed' && !call.pending && call.ok !== null)) continue;
        call.ok = n.status === 'completed';
        call.detail = 'task ' + n.status;
        call.ref = { ...call.ref, line: n.line };
    }
    out.calls = [...calls.values()];
    out.model = out.init?.model ?? null;

    // A slash command is expanded inline, without a Skill call. The session transcript records the loaded skill's
    // instructions as a meta message that starts with its base directory.
    for (const s of round.sessions ?? []) {
        const transcript = lines(read, s.file);
        if (!transcript) { out.problems.push('transcript missing: ' + s.file); continue; }
        if (s.main) out.loadEvidence = true;
        for (const { e, line } of transcript) {
            if (e.type !== 'user' || !e.isMeta) continue;
            const dir = textOf(e.message?.content).match(/^Base directory for this skill: (.+)/);
            if (dir) out.loads.push({ skill: dir[1].trim().split(/[\\/]/).pop(), ref: { file: s.file, line } });
        }
    }
    if (!out.loadEvidence) out.problems.push('no session transcript for ' + round.stream);
    return out;
}

const injectedSkill = (e) => e.type === 'response_item' && e.payload?.type === 'message' && e.payload.role === 'user'
    ? textOf(e.payload.content).match(/^<skill>\s*<name>(?:sw:)?([\w-]+)<\/name>/)?.[1] : null;

// A skill read by a command counts only when the command succeeded and returned the skill's own front matter.
function skillsRead(command, exitCode, status, output) {
    if (exitCode !== 0 || status === 'failed') return [];
    const cmd = Array.isArray(command) ? command.join(' ') : String(command);
    return [...cmd.matchAll(/skills\/([\w-]+)\/SKILL\.md/g)].map((m) => m[1]).filter((skill) => new RegExp('^name: ' + skill + '\\s*$', 'm').test(output ?? ''));
}

const mcpOk = (item) => item.status === 'completed' && !item.error && !item.result?.isError && !item.result?.is_error;
const mcpDetail = (item) => mcpOk(item) ? 'ok' : String(item.error?.message ?? textOf(item.result?.content));

export function readCodex(read, round) {
    const out = empty();
    const stream = lines(read, round.stream);
    if (!stream?.length) { out.problems.push('stream missing or empty: ' + round.stream); return out; }
    const rollouts = new Map();
    for (const s of round.sessions ?? []) {
        const l = lines(read, s.file);
        if (!l) out.problems.push('rollout missing: ' + s.file); else rollouts.set(s.thread, { ...s, l });
    }
    const main = [...rollouts.values()].find((r) => r.main);
    out.loadEvidence = Boolean(main);
    if (!main) out.problems.push('no rollout of the main thread for ' + round.stream);

    const open = new Map();
    const spawned = [];
    const states = new Map();
    let tokens = 0;
    for (const { e, line } of stream) {
        const item = e.item;
        const ref = { file: round.stream, line, toolCallId: item?.id };
        if (e.type === 'turn.completed') { out.complete = true; tokens += (e.usage?.input_tokens ?? 0) + (e.usage?.output_tokens ?? 0); }
        if (e.type === 'turn.failed') { out.complete = true; out.isError = true; out.finalText = e.error?.message ?? 'turn failed'; out.cut = outage(out.finalText); }
        if (!item) continue;
        if (e.type === 'item.started' && item.type === 'mcp_tool_call' && item.server === KB) open.set(item.id, { kind: 'kb', name: item.tool, ok: null, detail: 'started, never completed', ref });
        if (e.type !== 'item.completed') continue;
        if (item.type === 'mcp_tool_call' && item.server === KB) {
            open.delete(item.id);
            out.calls.push({ kind: 'kb', name: item.tool, ok: mcpOk(item), detail: mcpDetail(item), ref });
        } else if (item.type === 'command_execution') {
            for (const skill of skillsRead(item.command, item.exit_code, item.status, item.aggregated_output)) out.loads.push({ skill, ref });
        } else if (item.type === 'collab_tool_call') {
            for (const [thread, s] of Object.entries(item.agents_states ?? {})) states.set(thread, s.status);
            if (item.tool === 'spawn_agent') {
                if (item.status === 'failed' || !item.receiver_thread_ids?.length) spawned.push({ thread: null, ok: false, ref, asked: String(item.prompt ?? '') });
                for (const thread of item.receiver_thread_ids ?? []) spawned.push({ thread, ok: item.status === 'failed' ? false : null, ref, asked: String(item.prompt ?? '') });
            }
        } else if (item.type === 'agent_message') out.finalText = item.text ?? out.finalText;
    }
    out.calls.push(...open.values());
    out.tokens = tokens || null;

    // Sub-agents: role and end of work come from their rollouts, nested spawns included.
    const known = new Set(spawned.map((s) => s.thread));
    for (const r of rollouts.values()) if (!r.main && !known.has(r.thread)) spawned.push({ thread: r.thread, ok: null, ref: { file: r.file, line: 1 } });
    for (const s of spawned) {
        const r = s.thread ? rollouts.get(s.thread) : null;
        const role = r?.l[0]?.e.payload?.agent_role ?? null;
        const end = r?.l.filter(({ e }) => e.type === 'event_msg' && ['task_complete', 'turn_aborted', 'error'].includes(e.payload?.type)).pop();
        let ok = s.ok, detail = ok === false ? 'spawn failed' : 'no result of the sub-agent';
        if (ok !== false && /errored|failed|not_found/i.test(states.get(s.thread) ?? '')) { ok = false; detail = 'agent state ' + states.get(s.thread); }
        else if (ok !== false && end) {
            // A failed turn can also end with task_complete: only its error field tells.
            const p = end.e.payload;
            ok = p.type === 'task_complete' && !p.error;
            detail = p.error ? String(p.error.message ?? JSON.stringify(p.error)) : p.message ?? p.type;
            // Stopped by the API: that says nothing about the sub-agent.
            if (!ok && outage(detail)) { ok = null; detail = outage(detail); }
        }
        // The skills this thread loaded itself: a forked rollout also repeats its parent's history.
        const loaded = new Set();
        for (const { e } of r?.l ?? []) {
            const skill = injectedSkill(e);
            if (skill) loaded.add(skill);
            const item = e.payload?.type === 'item_completed' && e.payload.thread_id === r.thread ? e.payload.item : null;
            if (item?.type === 'CommandExecution') for (const name of skillsRead(item.command, item.exit_code, item.status, item.aggregated_output)) loaded.add(name);
        }
        out.calls.push({ kind: 'agent', name: role === null ? null : bare(role), ok, detail, loaded, asked: s.asked ?? '', ref: end ? { file: r.file, line: end.line, toolCallId: s.ref.toolCallId } : s.ref });
    }

    // The stream shows a rejected sub-agent name only as a failed spawn; the rollout has the reason.
    // A forked rollout repeats its parent's history, so each call counts once.
    const rejected = new Set();
    for (const r of rollouts.values()) {
        for (const { e, line } of r.l) {
            if (e.type !== 'response_item' || e.payload?.type !== 'function_call_output' || rejected.has(e.payload.call_id)) continue;
            const text = typeof e.payload.output === 'string' ? e.payload.output : textOf(e.payload.output?.content ?? e.payload.output);
            if (!/^\s*(?:unknown agent_type|agent type is currently not available)/.test(text)) continue;
            rejected.add(e.payload.call_id);
            out.calls.push({ kind: 'agent', name: text.match(/agent_type '([^']+)'/)?.[1] ?? null, ok: false, rejected: true, detail: text, asked: '', ref: { file: r.file, line, toolCallId: e.payload.call_id } });
        }
    }

    for (const r of rollouts.values()) {
        for (const { e, line } of r.l) {
            const skill = injectedSkill(e);
            if (skill) out.loads.push({ skill, ref: { file: r.file, line } });
            if (e.type === 'turn_context' && r.main) out.model ??= e.payload?.model ?? null;
            if (r.main || e.payload?.type !== 'item_completed' || e.payload.thread_id !== r.thread) continue;
            const item = e.payload.item ?? {};
            const ref = { file: r.file, line, toolCallId: item.id };
            if (item.type === 'McpToolCall' && item.server === KB) out.calls.push({ kind: 'kb', name: item.tool, ok: mcpOk(item), detail: mcpDetail(item), ref });
            if (item.type === 'CommandExecution') for (const s of skillsRead(item.command, item.exit_code, item.status, item.aggregated_output)) out.loads.push({ skill: s, ref });
        }
    }
    return out;
}

export const readers = { claude: readClaude, codex: readCodex };
