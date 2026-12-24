// Agent adapters: run one skill headless and return a normalised trace.
// Every adapter returns { agent, exitCode, toolCalls: [{ name, input }], finalText, costUsd, logFile }.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const KB = 'ShopwareDevKnowledgeBase';

function run(cmd, args, { cwd, logFile, timeoutMs, env = {} }) {
    return new Promise((resolve) => {
        const log = createWriteStream(logFile);
        const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
        let out = '';
        child.stdout.on('data', (d) => { out += d; log.write(d); });
        child.stderr.on('data', (d) => log.write(d));
        const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
        child.on('close', (code) => { clearTimeout(timer); log.end(); resolve({ code, out }); });
    });
}

function jsonLines(out) {
    return out.split('\n').filter((l) => l.startsWith('{')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

const claude = {
    name: 'claude',
    host: 'claude-code',
    skillsDir: '.claude/skills',
    agentsDir: '.claude/agents',
    agentExt: '.md',
    prompt: (skill, args) => `/${skill} ${args}`.trim(),
    async run({ skill, args, cwd, logDir, timeoutMs, budgetUsd, tag = '' }) {
        const logFile = join(logDir, `claude-${skill}${tag}.jsonl`);
        const allowed = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'Skill', 'Agent', 'Task', 'TodoWrite', `mcp__${KB}`];
        const { code, out } = await run('claude', [
            '-p', this.prompt(skill, args),
            '--output-format', 'stream-json', '--verbose',
            '--permission-mode', 'acceptEdits',
            '--allowedTools', allowed.join(','),
            '--max-budget-usd', String(budgetUsd),
            // Only the project's MCP servers, so the run does not depend on personal connectors.
            '--strict-mcp-config', '--mcp-config', join(cwd, '.mcp.json'),
            ...(process.env.MODEL ? ['--model', process.env.MODEL] : []),
        // Sub-agents run in the foreground: a headless run ends with the main turn, and a background
        // sub-agent still at work (a QA writing tests, say) would be cut off with it.
        ], { cwd, logFile, timeoutMs, env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } });
        const events = jsonLines(out);
        const toolCalls = [];
        for (const e of events) {
            if (e.type !== 'assistant') continue;
            for (const c of e.message?.content ?? []) {
                if (c.type === 'tool_use') toolCalls.push({ name: c.name === 'Task' ? 'Agent' : c.name, input: c.input ?? {}, subagent: Boolean(e.parent_tool_use_id) });
            }
        }
        const result = events.findLast((e) => e.type === 'result');
        const init = events.find((e) => e.type === 'system' && e.subtype === 'init') ?? {};
        return {
            agent: 'claude',
            exitCode: result?.is_error ? 1 : code,
            toolCalls,
            finalText: result?.result ?? '',
            costUsd: result?.total_cost_usd ?? null,
            skillsAvailable: init.skills ?? null,
            mcpStatus: Object.fromEntries((init.mcp_servers ?? []).map((s) => [s.name, s.status])),
            logFile,
        };
    },
};

// A Codex sub-agent's trace, read from ~/.codex/sessions/**/rollout-*-<thread id>.jsonl, nested spawns included.
function codexRollout(threadId) {
    const root = join(homedir(), '.codex/sessions');
    const find = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            const p = join(dir, e.name);
            if (e.isDirectory()) { const r = find(p); if (r) return r; } else if (e.name.endsWith(threadId + '.jsonl')) return p;
        }
        return null;
    };
    return existsSync(root) ? find(root) : null;
}

function codexSubagent(threadId, depth = 0) {
    const file = codexRollout(threadId);
    if (!file) return [{ name: 'Agent', input: { thread: threadId, subagent_type: 'unknown' } }];
    const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
    let role = 'unknown';
    try { role = JSON.parse(lines[0]).payload?.agent_role ?? role; } catch { /* keep unknown */ }
    const calls = [{ name: 'Agent', input: { thread: threadId, subagent_type: role } }];
    for (const l of lines.slice(1)) {
        if (l.includes('skills/')) calls.push({ name: 'Bash', input: { command: l.slice(0, 4000) }, subagent: true });
        const kb = l.match(/"server":"ShopwareDevKnowledgeBase","tool":"(\w+)"/) ?? l.match(/mcp__ShopwareDevKnowledgeBase__(\w+)/);
        if (kb) calls.push({ name: 'mcp__' + KB + '__' + kb[1], input: {}, subagent: true });
        if (depth < 3) for (const m of l.matchAll(/"receiver_thread_ids":\[([^\]]*)\]/g)) {
            for (const id of m[1].match(/[0-9a-f-]{36}/g) ?? []) calls.push(...codexSubagent(id, depth + 1));
        }
    }
    return calls;
}

const codex = {
    name: 'codex',
    host: 'codex',
    skillsDir: '.agents/skills',
    agentsDir: '.codex/agents',
    agentExt: '.toml',
    prompt: (skill, args) => `Use the $${skill} skill: ${args}`.trim(),
    async run({ skill, args, cwd, logDir, timeoutMs, tag = '' }) {
        const logFile = join(logDir, `codex-${skill}${tag}.jsonl`);
        const { code, out } = await run('codex', [
            'exec', '--json', '--sandbox', 'workspace-write', '--subagents', '-C', cwd,
            // Trusted for this run only, so .codex/ loads; nothing is written to ~/.codex/config.toml.
            // An inline table: Codex splits a dotted -c key on every dot, also inside a quoted path.
            '-c', 'projects={"' + cwd + '"={trust_level="trusted"}}',
            ...(process.env.MODEL ? ['-m', process.env.MODEL] : []),
            this.prompt(skill, args),
        ], { cwd, logFile, timeoutMs });
        const events = jsonLines(out);
        const toolCalls = [];
        let finalText = '';
        for (const e of events) {
            const item = e.item;
            if (!item || e.type !== 'item.completed') continue;
            if (item.type === 'mcp_tool_call') toolCalls.push({ name: `mcp__${item.server}__${item.tool}`, input: item.arguments ?? {} });
            else if (item.type === 'command_execution') {
                toolCalls.push({ name: 'Bash', input: { command: item.command } });
                const m = String(item.command).match(/skills\/([\w-]+)\/SKILL\.md/);
                if (m) toolCalls.push({ name: 'Skill', input: { skill: m[1] } });
            } else if (item.type === 'collab_tool_call' && item.tool === 'spawn_agent') {
                // The JSONL carries only the thread id; the role and the sub-agent's own work are in its session rollout.
                for (const id of item.receiver_thread_ids ?? []) toolCalls.push(...codexSubagent(id));
            } else if (item.type === 'agent_message') finalText = item.text ?? finalText;
        }
        const started = events.find((e) => e.type === 'mcp_server.started' || e.type === 'thread.started') ?? {};
        // Codex reports tokens, not money: sum the usage of every turn.
        const tokens = events.filter((e) => e.type === 'turn.completed').reduce((n, e) => n + (e.usage?.input_tokens ?? 0) + (e.usage?.output_tokens ?? 0), 0);
        return { agent: 'codex', exitCode: code, toolCalls, finalText, costUsd: null, tokens, skillsAvailable: null, mcpStatus: started.mcp_servers ?? null, logFile };
    },
};

export const AGENTS = { claude, codex };

export function selectedAgent() {
    const name = process.env.AGENT ?? 'claude';
    const agent = AGENTS[name];
    if (!agent) throw new Error(`AGENT must be one of: ${Object.keys(AGENTS).join(', ')}`);
    return agent;
}

export function logDir(suiteDir) {
    const dir = join(suiteDir, '.runs', new Date().toISOString().replace(/[:.]/g, '-'));
    mkdirSync(dir, { recursive: true });
    return dir;
}

// Flow checks shared by every skill test.
// skillsAvailable / mcpStatus are null when the agent does not report them; those checks then rely on tool calls only.
export const flow = {
    skillDiscovered: (trace, skill) => trace.skillsAvailable === null || trace.skillsAvailable.includes(skill),
    // A slash command is expanded inline (no Skill call), so reading the skill's own files also counts.
    skillLoaded: (trace, skill) => trace.toolCalls.some((c) =>
        (c.name === 'Skill' && String(c.input.skill ?? '').endsWith(skill)) || JSON.stringify(c.input).includes(`skills/${skill}/`)),
    kbConnected: (trace) => trace.mcpStatus === null || trace.mcpStatus[KB] === 'connected',
    kbUsed: (trace) => trace.toolCalls.some((c) => c.name.startsWith(`mcp__${KB}__`)),
    subagentSpawned: (trace) => trace.toolCalls.some((c) => c.name === 'Agent'),
    // A sub-agent whose type or prompt names one of the given agent names.
    spawned: (trace, ...names) => trace.toolCalls.some((c) => c.name === 'Agent' && names.some((n) => JSON.stringify(c.input).includes(n))),
    agentCalls: (trace) => trace.toolCalls.filter((c) => c.name === 'Agent').length,
};
