import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyze } from '../lib/analyze.mjs';
import { markdown } from '../lib/report.mjs';
import { STAGES, VERIFIERS } from '../lib/stages.mjs';
import { PRD, REPORT, evidence } from './evidence.mjs';

const check = (result, id) => result.checks.find((c) => c.id === id);
const rating = (result, skill) => result.skills.find((s) => s.skill === skill).rating;
const notPassing = (result, kind) => result.checks.filter((c) => c.kind === kind && c.status !== 'pass').map((c) => c.id + ' ' + c.status + ': ' + c.reason);

for (const agent of ['claude', 'codex']) {
    test(agent + ': a healthy chain passes and every skill is alive', (t) => {
        const result = analyze(evidence(t, { agent }));
        assert.deepEqual(notPassing(result, 'flow'), []);
        assert.deepEqual(notPassing(result, 'quality'), []);
        assert.equal(result.exitCode, 0);
        assert.deepEqual(result.skills.map((s) => s.rating), STAGES.map(() => 'alive'));
        assert.equal(result.specsEditor, 'works');
        assert.ok(result.checks.every((c) => c.evidence.file), 'every result points to evidence');
    });

    test(agent + ': failed skill, KB and sub-agent calls are a flow failure', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: { skill: true, kb: true, agent: true } } }));
        for (const id of ['1.skill', '1.kb', '1.agent.product-manager']) assert.equal(check(result, id).status, 'fail', id + ': ' + check(result, id).reason);
        assert.equal(result.exitCode, 1);
        assert.equal(rating(result, 'sw-design-requirements'), 'broken');
    });

    test(agent + ': a call without a result is unknown, not a pass', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: { noResult: true } } }));
        for (const id of ['1.kb', '1.agent.product-manager']) assert.equal(check(result, id).status, 'unknown', id + ': ' + check(result, id).reason);
        assert.equal(result.exitCode, 2);
        assert.equal(rating(result, 'sw-design-requirements'), 'unknown');
    });

    test(agent + ': a missing stream is unknown', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: { noStream: true } } }));
        for (const id of ['1.skill', '1.kb', '1.agent.product-manager']) assert.equal(check(result, id).status, 'unknown', id);
        assert.equal(result.exitCode, 2);
    });

    test(agent + ': low confidence, an uncovered criterion and red PHPUnit are quality notes only', (t) => {
        const docs = {
            [PRD]: '| **ID** | SDD-1 |\n| **Status** | Draft |\n| **Confidence** | 40% |\n## 1. Problem & Goal\n## 2. Scope\n## 3. Acceptance Criteria\n- **AC-1** a\n- **AC-2** b\n- **AC-3** c\n',
            [REPORT]: '| **Overall verdict** | not fully verified |\n| AC-1 | pass |\n',
            'custom/plugins/X/tests/NoteTest.php': '// AC-1 only',
        };
        const result = analyze(evidence(t, { agent, docs, phpunit: 2 }));
        assert.deepEqual(notPassing(result, 'flow'), []);
        assert.equal(result.exitCode, 0);
        for (const id of ['1.ready', '2.ac-coverage', '3.phpunit', '3.ac-tests', '4.verdict']) assert.equal(check(result, id).status, 'fail', id);
    });

    test(agent + ': each rating value is reached', (t) => {
        const faults = { requirements: {}, solution: { agent: true }, implementation: { noOutput: true }, verification: { noStream: true } };
        const result = analyze(evidence(t, { agent, stages: Object.keys(faults), faults }));
        assert.deepEqual(result.skills.map((s) => s.rating), ['alive', 'partly broken', 'broken', 'unknown', 'unknown']);
        assert.equal(result.exitCode, 1);
    });

    test(agent + ': a stage that did not run is unknown', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'] }));
        assert.equal(rating(result, 'sw-design-solution'), 'unknown');
        assert.equal(result.exitCode, 0);
        assert.equal(result.fullPluginChain, false);
    });
}

test('claude: the plugin and the installer mode are both read from the session', (t) => {
    for (const mode of ['plugin', 'installer']) {
        const result = analyze(evidence(t, { mode }));
        assert.equal(result.installMode.observed, mode);
        assert.equal(result.exitCode, 0, notPassing(result, 'flow').join('\n'));
        assert.equal(result.fullPluginChain, mode === 'plugin');
    }
});

test('codex: the installer mode is recorded', (t) => {
    const result = analyze(evidence(t, { agent: 'codex' }));
    assert.equal(result.installMode.mode, 'installer');
    assert.match(markdown(result, 'x'), /Not a full chain run against a plugin installation/);
});

for (const agent of ['claude', 'codex']) {
    test(agent + ': a run that ends in an error or with a non-zero exit is a flow failure', (t) => {
        for (const fault of [{ errorResult: true }, { exitCode: 1 }, { exitCode: null }]) {
            const result = analyze(evidence(t, { agent, faults: { requirements: fault } }));
            assert.equal(check(result, '1.run.round-1').status, 'fail', JSON.stringify(fault));
            assert.equal(check(result, '1.run.round-1').kind, 'flow');
            assert.equal(result.exitCode, 1);
            assert.equal(rating(result, 'sw-design-requirements'), 'partly broken');
        }
    });

    test(agent + ': a run that was cut off is unknown, not alive', (t) => {
        const result = analyze(evidence(t, { agent, faults: { requirements: { noEnd: true } } }));
        assert.equal(check(result, '1.run.round-1').status, 'unknown');
        assert.equal(result.exitCode, 2);
        assert.equal(rating(result, 'sw-design-requirements'), 'unknown');
    });
}

test('codex: a sub-agent whose turn ends with an error did not succeed', (t) => {
    const result = analyze(evidence(t, { agent: 'codex', stages: ['requirements'], faults: { requirements: { agentError: true } } }));
    assert.equal(check(result, '1.agent.product-manager').status, 'fail');
    assert.match(check(result, '1.agent.product-manager').reason, /invalid request/);
    assert.equal(result.exitCode, 1);
});

test('codex: a sub-agent stopped by an API outage is unknown', (t) => {
    const result = analyze(evidence(t, { agent: 'codex', stages: ['requirements'], faults: { requirements: { agentError: true, agentErrorText: 'stream disconnected before completion' } } }));
    assert.equal(check(result, '1.agent.product-manager').status, 'unknown');
    assert.equal(result.exitCode, 2);
});

test('claude: the KB status is checked at the start of every stage', (t) => {
    const cases = [['connected', 'pass'], [null, 'fail'], ['disabled', 'fail'], ['needs-auth', 'fail'], ['failed', 'fail'], ['pending', 'unknown']];
    for (const [kbStatus, status] of cases) {
        for (const [n, stage] of [[3, 'implementation'], [4, 'verification'], [5, 'documentation']]) {
            const result = analyze(evidence(t, { stages: [stage], faults: { [stage]: { kbStatus } } }));
            assert.equal(check(result, n + '.kb-status.round-1').status, status, stage + ' ' + kbStatus);
            assert.equal(check(result, n + '.kb'), undefined);
            assert.equal(result.exitCode, { pass: 0, fail: 1, unknown: 2 }[status]);
        }
    }
    const later = analyze(evidence(t, { stages: ['requirements'], faults: { requirements: { kbStatus: 'pending' } } }));
    assert.equal(check(later, '1.kb-status.round-1').status, 'pass');
});

test('claude: a session with both copies is not a plugin chain', (t) => {
    const result = analyze(evidence(t, { mode: 'both' }));
    assert.equal(result.installMode.observed, 'both');
    assert.equal(result.installMode.mode, 'installer');
    assert.equal(result.fullPluginChain, false);
    assert.equal(result.exitCode, 0, notPassing(result, 'flow').join('\n'));
    assert.match(markdown(result, 'x'), /Both copies were loaded/);
});

test('claude: a stream without an init event leaves discovery unknown', (t) => {
    const result = analyze(evidence(t, { stages: ['requirements'], faults: { requirements: { noInit: true } } }));
    assert.equal(check(result, '1.discovered.round-1').status, 'unknown');
    assert.equal(result.exitCode, 2);
});

test('codex: there is no skill list and no discovery check', (t) => {
    assert.ok(!analyze(evidence(t, { agent: 'codex' })).checks.some((c) => c.id.includes('.discovered.')));
});

for (const agent of ['claude', 'codex']) {
    const [ac, arch, quality] = VERIFIERS;
    const verified = (t, verifiers) => check(analyze(evidence(t, { agent, stages: ['verification'], faults: { verification: { verifiers } } })), '4.agent.verifiers');

    test(agent + ': each verifier is recognised by its own session or by what it was asked', (t) => {
        for (const shows of ['own', 'asked', 'both']) assert.equal(verified(t, VERIFIERS.map((skill) => ({ skill, shows }))).status, 'pass', shows);
    });

    test(agent + ': three sub-agents are not enough, each verifier needs its own', (t) => {
        const twice = verified(t, [{ skill: ac }, { skill: ac }, { skill: arch }]);
        assert.equal(twice.status, 'fail');
        assert.match(twice.reason, new RegExp(quality));
        // A helper that belongs to no verifier neither replaces one nor proves it missing.
        assert.equal(verified(t, [{ skill: ac }, { skill: arch }, { skill: null }]).status, 'unknown');
        assert.equal(verified(t, [{ skill: ac }, { skill: arch }, { skill: quality, failed: true }, { skill: null }]).status, 'unknown');
    });
}

test('claude: a failed verifier is a failure', (t) => {
    const verifiers = VERIFIERS.map((skill, i) => ({ skill, failed: i === 2 }));
    assert.equal(check(analyze(evidence(t, { stages: ['verification'], faults: { verification: { verifiers } } })), '4.agent.verifiers').status, 'fail');
});

test('claude: the task notification decides over a background launch', (t) => {
    for (const [notification, status] of [['failed', 'fail'], ['completed', 'pass'], [null, 'unknown']]) {
        const result = analyze(evidence(t, { stages: ['requirements'], faults: { requirements: { background: { notification } } } }));
        assert.equal(check(result, '1.agent.product-manager').status, status, String(notification));
    }
});

for (const agent of ['claude', 'codex']) {
    const cut = { interrupted: true, exitCode: null, noEnd: true, noOutput: true };

    test(agent + ': an interruption before the document exists is unknown, not a broken skill', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'], editor: false, faults: { requirements: { ...cut, skill: true, noResult: true } } }));
        for (const id of ['1.run.round-1', '1.skill', '1.kb', '1.output']) assert.equal(check(result, id).status, 'unknown', id + ': ' + check(result, id).reason);
        assert.equal(rating(result, 'sw-design-requirements'), 'unknown');
        assert.equal(result.exitCode, 2);
    });

    test(agent + ': the stages that finished before an interruption keep their result', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements', 'solution', 'implementation'], faults: { implementation: cut } }));
        assert.deepEqual(result.skills.slice(0, 3).map((s) => s.rating), ['alive', 'alive', 'unknown']);
        assert.equal(check(result, '3.output').status, 'unknown');
        assert.equal(result.exitCode, 2);
    });

    test(agent + ': a run stopped by a limit or an API outage is unknown with the reason', (t) => {
        const stopped = { exitCode: 1, noOutput: true, noResult: true };
        const faults = [[{ ...stopped, exitCode: null, noEnd: true, timedOut: true }, /time limit/], [{ ...stopped, cut: 'outage' }, /API outage/]];
        if (agent === 'claude') faults.push([{ ...stopped, cut: 'budget' }, /cost limit/]);
        for (const [fault, reason] of faults) {
            const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: fault } }));
            assert.match(check(result, '1.run.round-1').reason, reason);
            for (const id of ['1.run.round-1', '1.kb', '1.agent.product-manager', '1.output']) assert.equal(check(result, id).status, 'unknown', id + ' ' + reason);
            assert.equal(rating(result, 'sw-design-requirements'), 'unknown');
            assert.equal(result.exitCode, 2);
        }
    });

    test(agent + ': the missing input after a stopped run is unknown, after a finished one a failure', (t) => {
        for (const [fault, status] of [[{ timedOut: true, noOutput: true }, 'unknown'], [{ noOutput: true }, 'fail']]) {
            const dir = evidence(t, { agent, stages: ['requirements', 'solution'], faults: { requirements: fault } });
            const path = join(dir, 'manifest.json'), manifest = JSON.parse(readFileSync(path, 'utf8'));
            Object.assign(manifest.stages[1], { inputs: [{ kind: 'prd', present: false, path: null }], notStarted: 'missing input: prd', rounds: [] });
            writeFileSync(path, JSON.stringify(manifest));
            assert.equal(check(analyze(dir), '2.input').status, status);
        }
    });

    test(agent + ': a rejected sub-agent name fails, also when a later call works or the run is stopped', (t) => {
        for (const fault of [{ rejected: true }, { rejected: true, timedOut: true }]) {
            const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: fault } }));
            assert.equal(check(result, '1.agent.product-manager').status, 'pass');
            assert.equal(check(result, '1.agent-names').status, 'fail');
            assert.match(check(result, '1.agent-names').reason, /sw-unknown/);
            assert.equal(rating(result, 'sw-design-requirements'), 'partly broken');
        }
    });

    test(agent + ': kb_status alone does not show that the KB was used', (t) => {
        const run = (stage) => analyze(evidence(t, { agent, stages: [stage], faults: { [stage]: { kbTool: 'kb_status' } } }));
        assert.equal(check(run('requirements'), '1.kb').status, 'fail');
        assert.equal(check(run('documentation'), '5.kb'), undefined);
    });

    test(agent + ': other failed calls are listed and do not change the result', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: { kbExtra: true } } }));
        assert.equal(result.exitCode, 0);
        assert.deepEqual(result.failedCalls.map((c) => [c.stage, c.kind, c.name]), [['requirements', 'kb', 'read_doc']]);
        assert.match(markdown(result, 'x'), /## Failed calls[\s\S]*\| kb read_doc \|/);
    });
}

test('editor evidence that was not collected is unknown', (t) => {
    const result = analyze(evidence(t, { editor: false }));
    assert.equal(result.specsEditor, 'unknown');
    assert.equal(result.exitCode, 2);
});

test('the same evidence gives the same result and report', (t) => {
    const dir = evidence(t);
    assert.deepEqual(analyze(dir), analyze(dir));
    assert.equal(markdown(analyze(dir), 'x'), markdown(analyze(dir), 'x'));
});

test('PHPUnit with exit 0 passes only when its saved output shows that tests ran', (t) => {
    const cases = [
        ['OK (1 test, 1 assertion)', 'pass'],
        ['\x1b[30;43mOK, but there were issues!\x1b[0m', 'pass'],
        ['\x1b[30;43mNo tests executed!\x1b[0m', 'unknown'],
        [null, 'unknown'],
    ];
    for (const [phpunitText, status] of cases) {
        const result = analyze(evidence(t, { phpunitText }));
        const phpunit = check(result, '3.phpunit');
        assert.equal(phpunit.status, status, String(phpunitText));
        assert.equal(phpunit.kind, 'quality');
        assert.equal(result.exitCode, 0);
        assert.equal(result.flow, 'pass');
    }
    const reason = check(analyze(evidence(t, { phpunitText: 'No tests executed!' })), '3.phpunit').reason;
    assert.equal(reason, 'PHPUnit of custom/plugins/X exit 0, no tests executed');
});

test('a spec that was never written leaves quality unknown', (t) => {
    const result = analyze(evidence(t, { stages: ['solution'], faults: { solution: { noOutput: true } } }));
    assert.equal(check(result, '2.output').status, 'fail');
    assert.equal(check(result, '2.header').status, 'unknown');
});
