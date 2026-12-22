// Minimal MCP stdio client: start a server from .mcp.json and call its tools, no LLM involved.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Claude Code declares servers in .mcp.json, Codex in .codex/config.toml ([mcp_servers.<name>] command/args).
function serverConfig(root, server) {
    const json = join(root, '.mcp.json');
    if (existsSync(json)) { const c = JSON.parse(readFileSync(json, 'utf8')).mcpServers?.[server]; if (c) return c; }
    const toml = join(root, '.codex/config.toml');
    if (!existsSync(toml)) return null;
    const block = readFileSync(toml, 'utf8').split('[mcp_servers.' + server + ']')[1]?.split(/\n\[/)[0];
    if (!block) return null;
    const command = block.match(/^command\s*=\s*"([^"]+)"/m)?.[1];
    const args = block.match(/^args\s*=\s*(\[.*\])/m)?.[1];
    return command ? { command, args: args ? JSON.parse(args) : [] } : null;
}

export async function mcpClient(root, server) {
    const cfg = serverConfig(root, server);
    if (!cfg) throw new Error(server + ' not in .mcp.json or .codex/config.toml');
    const child = spawn(cfg.command, cfg.args ?? [], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...(cfg.env ?? {}) } });
    let buf = '', nextId = 1;
    const pending = new Map();
    child.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line) continue;
            let msg; try { msg = JSON.parse(line); } catch { continue; }
            if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
        }
    });
    const request = (method, params, timeoutMs = 120_000) => new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, timeoutMs);
        pending.set(id, (m) => { clearTimeout(timer); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); });
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
    const info = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'sdd-tests', version: '1' } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    return {
        info,
        listTools: async () => (await request('tools/list', {})).tools,
        call: async (name, args) => {
            const r = await request('tools/call', { name, arguments: args });
            return { isError: Boolean(r.isError), text: (r.content ?? []).map((c) => c.text ?? '').join('\n') };
        },
        close: () => child.kill(),
    };
}
