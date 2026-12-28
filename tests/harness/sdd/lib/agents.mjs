// Agent adapters for collection: run one skill headless, keep the raw output, copy the session files next to it.
// Nothing here interprets a result; lib/traces.mjs does that from the saved files.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { KB } from './stages.mjs';

// Every process below pid, also those that left its process group. Empty where there is no ps.
function descendants(pid) {
    let rows = [];
    try {
        rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', detached: true, stdio: ['ignore', 'pipe', 'ignore'] })
            .trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
    } catch { return []; }
    const below = (p) => rows.filter(([, parent]) => parent === p).flatMap(([child]) => [child, ...below(child)]);
    return below(pid);
}

let stopRunning = null;
// Stops the agent that is running, with its children.
export function stopAgent() { stopRunning?.(); }

function spawnLogged(cmd, args, { cwd, stdoutFile, stderrFile, timeoutMs, env = {} }) {
    return new Promise((resolve) => {
        const out = createWriteStream(stdoutFile), err = createWriteStream(stderrFile);
        let timedOut = false, spawnError = null;
        // Its own process group: a Ctrl-C in the terminal reaches only collect, which then stops the agent as a whole.
        const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env }, detached: true });
        let targets = null, force = null;
        const signalAll = (signal) => { for (const pid of targets) { try { process.kill(pid, signal); } catch { /* already gone */ } } };
        const stopTree = () => {
            if (targets || !child.pid) return;
            targets = [-child.pid, child.pid, ...descendants(child.pid)];
            signalAll('SIGTERM');
            force = setTimeout(() => signalAll('SIGKILL'), 5000);
        };
        stopRunning = stopTree;
        child.stdout.pipe(out);
        child.stderr.pipe(err);
        const timer = setTimeout(() => { timedOut = true; stopTree(); }, timeoutMs);
        child.on('error', (e) => { spawnError = e.message; });
        child.on('close', (code) => {
            clearTimeout(timer);
            stopRunning = null;
            if (targets) { clearTimeout(force); signalAll('SIGKILL'); }
            let open = 2;
            const done = () => { if (--open === 0) resolve({ exitCode: code, timedOut, spawnError }); };
            out.end(done);
            err.end(done);
        });
    });
}

export function jsonLines(text) {
    return text.split('\n').map((l) => { if (!l.startsWith('{')) return null; try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

function findFiles(dir, match, acc = []) {
    if (!existsSync(dir)) return acc;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) findFiles(p, match, acc); else if (match(e.name)) acc.push(p);
    }
    return acc;
}

const claude = {
    name: 'claude',
    host: 'claude-code',
    binary: 'claude',
    prompt: (skill, args, mode) => ('/' + (mode === 'plugin' ? 'sw:' : '') + skill + ' ' + args).trim(),
    async invoke({ prompt, cwd, stdoutFile, stderrFile, timeoutMs, budgetUsd, model }) {
        const allowed = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'Skill', 'Agent', 'Task', 'TodoWrite', 'mcp__' + KB];
        return spawnLogged('claude', [
            '-p', prompt,
            '--output-format', 'stream-json', '--verbose',
            '--permission-mode', 'acceptEdits',
            '--allowedTools', allowed.join(','),
            '--max-budget-usd', String(budgetUsd),
            // Only the project's MCP servers, so the run does not depend on personal connectors.
            '--strict-mcp-config', '--mcp-config', join(cwd, '.mcp.json'),
            ...(model ? ['--model', model] : []),
        // Sub-agents run in the foreground: a headless run ends with the main turn, and a background
        // sub-agent still at work (a QA writing tests, say) would be cut off with it.
        ], { cwd, stdoutFile, stderrFile, timeoutMs, env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } });
    },
    // The session transcripts: the stream does not show that a slash command loaded its skill, the transcript does.
    saveSessions(streamFile, destDir) {
        const ids = [...new Set(jsonLines(readFileSync(streamFile, 'utf8')).filter((e) => e.subtype === 'init').map((e) => e.session_id))];
        const root = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
        const saved = [], missing = [];
        if (!ids.length) missing.push('no session id in the stream');
        for (const id of ids) {
            const main = findFiles(root, (n) => n === id + '.jsonl')[0];
            if (!main) { missing.push('transcript of session ' + id); continue; }
            const subDir = join(main.slice(0, -'.jsonl'.length), 'subagents');
            // Neutral names: evidence paths reach the committed report, session and agent ids must not.
            const files = [{ from: main, main: true }, ...findFiles(subDir, (n) => n.endsWith('.jsonl')).sort().map((f) => ({ from: f, main: false }))]
                .map((f, i) => ({ ...f, to: (f.main ? 'main-' : 'sub-') + (saved.length + i) + '.jsonl' }));
            mkdirSync(destDir, { recursive: true });
            for (const f of files) { copyFileSync(f.from, join(destDir, f.to)); saved.push({ file: f.to, main: f.main }); }
        }
        const model = jsonLines(readFileSync(streamFile, 'utf8')).find((e) => e.subtype === 'init')?.model ?? null;
        return { saved, missing, model };
    },
};

const codex = {
    name: 'codex',
    host: 'codex',
    binary: 'codex',
    prompt: (skill, args) => ('Use the $' + skill + ' skill: ' + args).trim(),
    async invoke({ prompt, cwd, stdoutFile, stderrFile, timeoutMs, model }) {
        return spawnLogged('codex', [
            'exec', '--json', '--sandbox', 'workspace-write', '--subagents', '-C', cwd,
            // Trusted for this run only, so .codex/ loads; nothing is written to ~/.codex/config.toml.
            // An inline table: Codex splits a dotted -c key on every dot, also inside a quoted path.
            '-c', 'projects={"' + cwd + '"={trust_level="trusted"}}',
            ...(model ? ['-m', model] : []),
            prompt,
        ], { cwd, stdoutFile, stderrFile, timeoutMs });
    },
    // The session rollouts of the main thread and of every sub-agent, nested spawns included.
    saveSessions(streamFile, destDir) {
        const events = jsonLines(readFileSync(streamFile, 'utf8'));
        const root = join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions');
        const all = findFiles(root, (n) => n.endsWith('.jsonl'));
        const main = events.find((e) => e.type === 'thread.started')?.thread_id;
        const saved = [], missing = [], seen = new Set();
        let model = null;
        const queue = main ? [main] : [];
        if (!main) missing.push('no thread id in the stream');
        for (const e of events) queue.push(...(e.item?.receiver_thread_ids ?? []));
        while (queue.length) {
            const id = queue.shift();
            if (seen.has(id)) continue;
            seen.add(id);
            const file = all.find((p) => p.endsWith(id + '.jsonl'));
            if (!file) { missing.push('rollout of thread ' + id); continue; }
            mkdirSync(destDir, { recursive: true });
            // Neutral names: evidence paths reach the committed report, thread ids must not. The manifest keeps the mapping.
            const name = id === main ? 'main.jsonl' : 'sub-' + (saved.filter((s) => !s.main).length + 1) + '.jsonl';
            copyFileSync(file, join(destDir, name));
            saved.push({ file: name, thread: id, main: id === main });
            // Only the thread's own items: a forked rollout also repeats its parent's history.
            for (const l of jsonLines(readFileSync(file, 'utf8'))) {
                if (id === main && l.type === 'turn_context') model ??= l.payload?.model ?? null;
                if (l.payload?.type !== 'item_completed' || l.payload.thread_id !== id) continue;
                const item = l.payload.item ?? {};
                queue.push(...(item.receiver_thread_ids ?? []), ...(item.agent_thread_id ? [item.agent_thread_id] : []));
            }
        }
        return { saved, missing, model };
    },
};

export const AGENTS = { claude, codex };
