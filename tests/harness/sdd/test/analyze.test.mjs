import { test } from 'node:test';
import assert from 'node:assert/strict';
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
    test(agent + ': a run that ends in an error, with a non-zero exit or at the time limit is a flow failure', (t) => {
        for (const fault of [{ errorResult: true }, { exitCode: 1 }, { exitCode: null }, { timedOut: true }]) {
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
    assert.match(check(result, '1.agent.product-manager').reason, /stream disconnected/);
    assert.equal(result.exitCode, 1);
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

    test(agent + ': the time limit is still a failure', (t) => {
        const result = analyze(evidence(t, { agent, stages: ['requirements'], faults: { requirements: { ...cut, interrupted: false, timedOut: true } } }));
        assert.equal(check(result, '1.run.round-1').status, 'fail');
        assert.equal(check(result, '1.output').status, 'fail');
        assert.equal(result.exitCode, 1);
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
