// The committed report and result file hold no session ids and no absolute paths of a user.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENTS } from '../lib/agents.mjs';
import { evidence } from './evidence.mjs';

const SUITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SESSION = '4ac9c93a-10e7-418a-af9f-86b3551d9216';
const THREAD = '01a2a3a5-d3dc-7052-bb32-fc360db073fc';
const CHILD = '01a2a3a6-1107-7a91-85aa-84e74edc0616';

function temp(t) {
    const dir = mkdtempSync(join(tmpdir(), 'sdd-report-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}
const put = (path, events) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, events.map((e) => JSON.stringify(e)).join('\n') + '\n'); };

for (const agent of ['claude', 'codex']) {
    test(agent + ': ids and user paths in error texts stay out of both report files', (t) => {
        // Long enough that cutting before masking would leave a piece of an id or a path.
        const leak = 'x'.repeat(100) + ' session ' + SESSION + ' at /Users/alice/code/secret.txt and /private/tmp/claude-501/-Users-alice-code/' + THREAD + '/tasks/a.output'
            + ' file:///home/alice/a C:\\Users\\alice\\a /x/project/specs/a.md /x/.claude/projects/-Users-alice-code/a ' + 'y'.repeat(200);
        const dir = evidence(t, { agent, faults: { requirements: { kb: true, kbText: leak, errorResult: true } }, collectionErrors: [{ step: 'session files', error: 'not found: rollout of thread ' + THREAD + ', transcript of session ' + SESSION + ' under /Users/alice/.codex' }] });
        const out = temp(t);
        spawnSync(process.execPath, [join(SUITE, 'analyze.mjs'), dir, '--out', out]);
        const files = readdirSync(out);
        assert.deepEqual(files.map((f) => f.split('.').pop()).sort(), ['json', 'md']);
        for (const f of files) {
            const text = readFileSync(join(out, f), 'utf8');
            assert.doesNotMatch(text, /alice|\/Users\/|\/home\/|\/private\/|[0-9a-f]{8}-[0-9a-f]{4}-/, f);
            assert.match(text, /<project>|&lt;project>/, f);
        }
    });
}

test('session files are saved under neutral names, the ids stay in the mapping', (t) => {
    const home = temp(t);
    const before = { CODEX_HOME: process.env.CODEX_HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
    t.after(() => { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
    process.env.CODEX_HOME = join(home, 'codex');
    process.env.CLAUDE_CONFIG_DIR = join(home, 'claude');
    put(join(home, 'codex/sessions/rollout-' + THREAD + '.jsonl'), [{ type: 'session_meta' }]);
    put(join(home, 'codex/sessions/rollout-' + CHILD + '.jsonl'), [{ type: 'session_meta' }]);
    put(join(home, 'claude/projects/p', SESSION + '.jsonl'), [{ type: 'user' }]);
    put(join(home, 'claude/projects/p', SESSION, 'subagents/agent-a7c40d502edb7e96b.jsonl'), [{ type: 'user' }]);
    put(join(home, 'codex.jsonl'), [{ type: 'thread.started', thread_id: THREAD }, { type: 'item.completed', item: { receiver_thread_ids: [CHILD] } }]);
    put(join(home, 'claude.jsonl'), [{ type: 'system', subtype: 'init', session_id: SESSION }]);

    const codex = AGENTS.codex.saveSessions(join(home, 'codex.jsonl'), join(home, 'out-codex'));
    assert.deepEqual(codex.saved.map((s) => [s.file, s.thread]), [['main.jsonl', THREAD], ['sub-1.jsonl', CHILD]]);
    const claude = AGENTS.claude.saveSessions(join(home, 'claude.jsonl'), join(home, 'out-claude'));
    assert.deepEqual(claude.saved.map((s) => s.file), ['main-0.jsonl', 'sub-1.jsonl']);
});
