// The Specs Editor, started the way the installed sw-specs-editor skill starts it, without an LLM.
// Saves what the CLI printed and what the page answered; stops only the session it started.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FEATURE } from './stages.mjs';

// The command prefix in the skill: "npx -y @shopware-ag/sw-agentic-harness@<v>", or "node <path>/cli.mjs" after ah-rewire.
export function editorCommand(skillText) {
    const line = skillText.match(/^\s*((?:npx|node) [^\n]*?) sw-specs-editor guide\s*$/m)?.[1];
    if (!line) return null;
    const [cmd, ...args] = line.split(/\s+/);
    const ok = cmd === 'node' ? args.length === 1 && args[0].endsWith('cli.mjs')
        : args.length === 2 && args[0] === '-y' && args[1].startsWith('@shopware-ag/sw-agentic-harness@');
    return ok ? { cmd, args } : null;
}

async function get(url) {
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        return { status: res.status, body: await res.text() };
    } catch (e) { return { status: null, error: e.message }; }
}

export async function collectEditor({ root, skillsDir, outDir, docRel }) {
    const skill = join(skillsDir ?? '', 'sw-specs-editor/SKILL.md');
    if (!skillsDir || !existsSync(skill)) return { collected: false, reason: 'the sw-specs-editor skill is not installed' };
    const command = editorCommand(readFileSync(skill, 'utf8'));
    if (!command) return { collected: false, reason: 'no known start command in the installed sw-specs-editor skill' };
    mkdirSync(join(outDir, 'editor'), { recursive: true });
    const log = [];
    // Offline: npx runs only a package the operator already has; a download is never made here.
    const run = (...args) => {
        const argv = [...command.args, 'sw-specs-editor', ...args];
        let code = 0, out = '';
        try {
            out = execFileSync(command.cmd, argv, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, env: { ...process.env, npm_config_offline: 'true' } });
        } catch (e) { code = e.status ?? 1; out = (e.stdout ?? '') + (e.stderr ?? '') + (e.status === null ? e.message : ''); }
        log.push('$ ' + [command.cmd, ...argv].join(' '), out, 'exit ' + code, '');
        return { code, out };
    };
    const save = (result) => { writeFileSync(join(outDir, 'editor/output.txt'), log.join('\n')); return { ...result, output: 'editor/output.txt' }; };
    const created = !docRel;
    const doc = docRel ?? 'specs/' + FEATURE + '-editor-probe.md';
    const sessionDir = join(root, 'var/.sw-agentic-harness/sw-specs-editor', doc.split('/').pop().replace(/\.md$/, '').replace(/-spec$/, '') + '-' + (doc.endsWith('-spec.md') ? 'spec' : 'prd'));
    const hadSession = existsSync(sessionDir);

    if (/^running: true$/m.test(run('status', '--doc', doc).out)) return save({ collected: false, reason: 'an editor session for ' + doc + ' is already running; it was left alone' });
    if (created) {
        mkdirSync(join(root, 'specs'), { recursive: true });
        writeFileSync(join(root, doc), '# Editor probe\n\n| | |\n| --- | --- |\n| **ID** | ' + FEATURE + ' |\n\n## 1. Problem & Goal\n\nProbe document of the SDD flow tests.\n');
    }
    try {
        const start = run('start', '--doc', doc);
        if (start.code !== 0 && /ENOTCACHED|only-if-cached|offline/i.test(start.out)) return save({ collected: false, reason: 'the editor package is not in the npm cache and collection does not download' });
        const url = start.out.match(/^SPECS_EDITOR_URL=(\S+)/m)?.[1] ?? null;
        const result = { collected: true, doc, command: [command.cmd, ...command.args].join(' '), startExitCode: start.code, url };
        if (url) {
            const page = await get(url), session = await get(url + 'api/session');
            if (page.body !== undefined) writeFileSync(join(outDir, 'editor/page.html'), page.body);
            writeFileSync(join(outDir, 'editor/http.json'), JSON.stringify({ url, page: { status: page.status, error: page.error }, session }, null, 2));
            Object.assign(result, { http: 'editor/http.json', page: page.body === undefined ? null : 'editor/page.html' });
            run('stop', '--doc', doc);
            const pid = Number(start.out.match(/^pid: (\d+)/m)?.[1]);
            for (let i = 0; i < 20 && (await get(url + 'api/lock')).status !== null; i++) {
                if (i === 10 && pid) { try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ } }
                await new Promise((r) => setTimeout(r, 200));
            }
            result.stopped = (await get(url + 'api/lock')).status === null;
        }
        return save(result);
    } finally {
        if (created) rmSync(join(root, doc), { force: true });
        if (!hadSession) rmSync(sessionDir, { recursive: true, force: true });
    }
}
