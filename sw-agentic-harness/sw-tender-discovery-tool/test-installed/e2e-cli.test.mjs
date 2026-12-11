// End-to-end, no page, on the real sample workbook in the installed project: the whole own-tabs
// workflow through the command of the installed `sw-discover-tender` skill alone, run from the
// project root with `specs/...` paths - exactly as an operator with no browser open would run it.
//
//   import -> intake --extraction <json> (a hand-made fixture, the shape a good extract agent
//   would return; intake confirms itself, own-tabs contract §3) -> (hand-written architect
//   report, as the skill would produce it) -> apply -> check --write -> report -> confirm ->
//   accept a proposal on the confirmed item (must reopen) -> answer the CQ -> export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '../lib/parse.mjs';
import { ANALYSIS, EXTRACTION, ROOT, SAMPLE, SLUG, field, generated, reset, sampleAbs, scratch, sha256, state, tender as run } from './helpers.mjs';

test('operator, no page: import -> intake --extraction (confirms itself) -> apply -> check -> report -> confirm -> accept (reopens) -> answer -> export', async () => {
  const root = ROOT;
  const beforeHash = sha256(sampleAbs);
  reset();
  const files = scratch({ 'extraction.json': EXTRACTION });
  try {

    // 1. import: writes the snapshot, the proposed mapping and the digest — no wizard any more.
    const imported = await run(['import', '--source', `specs/${SAMPLE}`]);
    assert.equal(imported.code, 0, imported.out + imported.err);
    assert.match(imported.out, /^digest: /m);

    // 2. intake --extraction: builds §4 from the extraction (a hand-made fixture standing in for
    // the skill's own `extract` job output).
        const intook = await run(['intake', ANALYSIS, '--source', `specs/${SAMPLE}`, '--extraction', files.paths['extraction.json']]);
    assert.equal(intook.code, 0, intook.out + intook.err);
    assert.match(intook.out, /^added: \d+$/m);

    const text0 = fs.readFileSync(path.join(root, ANALYSIS), 'utf8');
    // Own-tabs contract §3: intake confirms itself — no review step, no separate `intake-confirm`.
    assert.match(text0, /^intake: confirmed$/m);
    const model0 = parse(text0, { path: path.join(root, ANALYSIS) });
    assert.deepEqual(model0.errors, []);
    const ids = model0.items.map(i => i.id);
    assert.ok(ids.length >= 3, `expected at least 3 scope items, got ${ids.length}`);
    const [ootbId, isvId, blockedId] = ids;

    // 3. backward compatibility: `intake-confirm` on an already-confirmed document is a harmless
    // no-op ("already confirmed"), never a second confirmation step.
    const confirmedIntake = await run(['intake-confirm', ANALYSIS]);
    assert.equal(confirmedIntake.code, 0, confirmedIntake.out + confirmedIntake.err);
    assert.match(confirmedIntake.out, /already confirmed/);
    assert.match(fs.readFileSync(path.join(root, ANALYSIS), 'utf8'), /^intake: confirmed$/m);

    // 4. a hand-written architect report, exactly the shape the skill would produce: one OOTB
    // item, one ISV item (with a proposal, so step 8 has something to accept), one blocked by a
    // brand-new CQ with a fallback.
    const report = {
      cause: 'analyze group 1',
      items: [
        // No size sent for the OOTB item: D-6 auto-fills — (0 PD) from the coverage alone.
        { id: ootbId, coverage: 'OOTB', confidence: 'high', clientResponse: 'Stock Shopware covers this out of the box.', references: ['kb: OOTB coverage'] },
        {
          id: isvId, coverage: 'ISV', confidence: 'medium', size: 'M',
          clientResponse: 'An existing Store extension covers this; we install, configure and map the fields.',
          references: ['isv: Example Connector · Acme Software · 6.6, 6.7 · https://store.shopware.com/example-connector'],
          // AQ-2: a suggestion is mandatory for a non-OOTB coverage — noProposal is only accepted
          // once the item already has an accepted assumption covering it, which is not the case yet
          // here, so this first apply sends a real proposal too (step 9 adds a second one later).
          proposals: [{ statement: 'The client accepts the extension\'s bundled default settings.', pdSaved: 0.5 }],
        },
        { id: blockedId, blockedBy: 'new:0' },
      ],
      questions: [{ items: [blockedId], question: 'Is the default field mapping acceptable, or does it need a custom mapping?', options: [{ key: 'A', text: 'Default mapping', effect: 'no extra effort' }, { key: 'B', text: 'Custom mapping', effect: '+2 PD' }], fallback: 'A' }],
    };
    files.add('report.json', report);

    // 5. apply.
    const applied = await run(['apply', ANALYSIS, '--report', files.paths['report.json']]);
    assert.equal(applied.code, 0, applied.out + applied.err);

    let text = fs.readFileSync(path.join(root, ANALYSIS), 'utf8');
    assert.match(text, new RegExp(`\\| ${ootbId} \\| .* \\| OOTB \\|`));
    assert.match(text, /### CQ-1 ·/);

    // 6/7. check --write, then report.
    const checked = await run(['check', ANALYSIS, '--write']);
    assert.equal(checked.code, 0, checked.out + checked.err);
    const reported1 = await run(['report', ANALYSIS]);
    assert.equal(reported1.code, 0, reported1.out + reported1.err);
    assert.match(reported1.out, /^estimation_by_priority:/m);

    // 8. confirm the OOTB item.
    const confirmed = await run(['confirm', ANALYSIS, ootbId]);
    assert.equal(confirmed.code, 0, confirmed.out + confirmed.err);
    text = fs.readFileSync(path.join(root, ANALYSIS), 'utf8');
    assert.match(text, new RegExp(`\\| ${ootbId} \\| .* \\| confirmed \\d{4}-\\d{2}-\\d{2} \\|`));

    // 9. confirm the ISV item too. A bulk/single confirm rejects any *waiting* proposal on the
    // item it confirms (L-1/L-2), so the proposal to accept has to arrive afterwards — exactly
    // as it would from a later `reestimate` run's report.
    await run(['confirm', ANALYSIS, isvId]);
    const proposalReport = { cause: 'reestimate: partner asset found', items: [{ id: isvId, proposals: [{ statement: 'The client accepts the extension\'s default field mapping.', pdSaved: 1 }] }] };
    files.add('report2.json', proposalReport);
    const reapplied = await run(['apply', ANALYSIS, '--report', files.paths['report2.json']]);
    assert.equal(reapplied.code, 0, reapplied.out + reapplied.err);

    const pMatch = fs.readFileSync(state(SLUG, 'proposals.json'), 'utf8');
    const proposalId = JSON.parse(pMatch).find(p => p.item === isvId && p.status === 'waiting')?.id;
    assert.ok(proposalId, 'the ISV item\'s new proposal must be on record and waiting');
    const accepted = await run(['accept', ANALYSIS, proposalId]);
    assert.equal(accepted.code, 0, accepted.out + accepted.err);
    text = fs.readFileSync(path.join(root, ANALYSIS), 'utf8');
    assert.match(text, new RegExp(`\\| ${isvId} \\| .* \\| reopened \\|`), 'accepting a proposal on a confirmed item must reopen it immediately');

    // 10. answer the CQ that blocked the third item.
    const answered = await run(['answer', ANALYSIS, 'CQ-1', 'A']);
    assert.equal(answered.code, 0, answered.out + answered.err);
    text = fs.readFileSync(path.join(root, ANALYSIS), 'utf8');
    assert.match(text, /Answered \d{4}-\d{2}-\d{2}: A/);

    // final check/report, then export.
    const checked2 = await run(['check', ANALYSIS, '--write']);
    assert.equal(checked2.code, 0, checked2.out + checked2.err);
    const reported2 = await run(['report', ANALYSIS]);
    assert.equal(reported2.code, 0, reported2.out + reported2.err);
    assert.match(reported2.out, /^confirmed: 1 of \d+$/m);

    // 11. RC-4, decided agentically at export time: export first refuses (coverage tokens not
    // mapped yet), the agent runs `tokens --suggest`, decides the six-value -> client-token map
    // (here: takes the heuristic's own suggestion), writes it with `tokens --file` (keyed by the
    // fit-back map's own table `key`, contract §4), then exports — the file then carries real
    // client tokens, not our words.
    const refused = await run(['export', ANALYSIS]);
    assert.equal(refused.code, 1, refused.out + refused.err);
    assert.match(refused.err, /coverage tokens not mapped/);

    const suggested = await run(['tokens', ANALYSIS, '--suggest']);
    assert.equal(suggested.code, 0, suggested.out + suggested.err);
    const suggestedPayload = JSON.parse(suggested.out.slice(suggested.out.indexOf('{')));
    const keys = Object.keys(suggestedPayload.tables);
    assert.ok(keys.length > 0, 'sample A has at least one requirements table with a compliance column');
    const tokensMap = Object.fromEntries(keys.map(key => [key, suggestedPayload.tables[key].suggested]));
    files.add('tokens.json', tokensMap);

    const tokensApplied = await run(['tokens', ANALYSIS, '--file', files.paths['tokens.json']]);
    assert.equal(tokensApplied.code, 0, tokensApplied.out + tokensApplied.err);

    const exported = await run(['export', ANALYSIS]);
    assert.equal(exported.code, 0, exported.out + exported.err);
    assert.match(exported.out, /^wrote: /m);
    const outFile = path.resolve(root, field(exported.out, 'wrote').split(' (')[0]);
    assert.ok(fs.existsSync(outFile), `export did not write ${outFile}`);
    assert.ok(outFile.startsWith(state(SLUG) + path.sep), `the response workbook belongs under ${state(SLUG)}, got ${outFile}`);
    // The files the tool generated are under var/.sw-agentic-harness/, none beside the client's workbook in specs/.
    for (const f of ['import-map.json', 'import-digest.md', 'proposals.json']) assert.ok(generated(f), `${f} was not written under ${state(SLUG)}`);
    assert.equal(sha256(sampleAbs), beforeHash, 'the fixture workbook is untouched');
    // The first export's own `changed_since_last` names the id(s), not only the count (the §8 Log
    // line, checked separately, keeps the bare count).
    assert.equal(field(exported.out, 'changed_since_last'), `1 (${ootbId})`);
  } finally {
    files.cleanup();
  }
});
