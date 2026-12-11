// AC-22, on the real sample workbook in the installed project: a surgical export. Through the
// installed skill's command: import, intake, one confirmed item, `tokens`, `export`. The fixture
// workbook is byte-identical afterwards, and the exported file differs from it only in the
// workbook part and the sheet that holds the answered cell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { diffWorkbooks } from '../test/helpers/xlsx-diff.mjs';
import { ANALYSIS, ROOT, SLUG, field, importAndIntake, sampleAbs, scratch, sha256, state, tender } from './helpers.mjs';

test('AC-22: rfp-0001 (sample A) - surgical export, original hash unchanged, only answer cells differ', async () => {
  const beforeBytes = fs.readFileSync(sampleAbs);
  const beforeHash = sha256(sampleAbs);
  await importAndIntake(assert);

  const doc = fs.readFileSync(path.join(ROOT, ANALYSIS), 'utf8');
  const id = 'GEN-01';
  assert.match(doc, new RegExp(`\\| ${id} \\|`), `${id} must be a scope item of the sample`);
  const s = scratch({
    'report.json': { cause: 'installed export test', items: [{ id, coverage: 'OOTB', confidence: 'high', clientResponse: 'Confirmed.', references: ['kb: OOTB coverage'] }] },
  });
  try {
    const applied = await tender(['apply', ANALYSIS, '--report', s.paths['report.json']]);
    assert.equal(applied.code, 0, applied.out + applied.err);
    const confirmed = await tender(['confirm', ANALYSIS, id]);
    assert.equal(confirmed.code, 0, confirmed.out + confirmed.err);

    const suggested = await tender(['tokens', ANALYSIS, '--suggest']);
    assert.equal(suggested.code, 0, suggested.out + suggested.err);
    const payload = JSON.parse(suggested.out.slice(suggested.out.indexOf('{')));
    const tokens = scratch({ 'tokens.json': Object.fromEntries(Object.entries(payload.tables).map(([key, t]) => [key, t.suggested])) });
    try {
      const mapped = await tender(['tokens', ANALYSIS, '--file', tokens.paths['tokens.json']]);
      assert.equal(mapped.code, 0, mapped.out + mapped.err);
    } finally { tokens.cleanup(); }

    const exported = await tender(['export', ANALYSIS]);
    assert.equal(exported.code, 0, exported.out + exported.err);
    const out = path.resolve(ROOT, field(exported.out, 'wrote').split(' (')[0]);
    assert.ok(out.startsWith(state(SLUG) + path.sep), `the response workbook belongs under ${state(SLUG)}, got ${out}`);
    assert.ok(fs.existsSync(out), `export did not write ${out}`);

    assert.equal(sha256(sampleAbs), beforeHash, 'the fixture workbook is untouched');
    const diff = diffWorkbooks(beforeBytes, fs.readFileSync(out));
    const sheets = diff.changed.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const unexpected = diff.changed.filter(n => n !== 'xl/workbook.xml' && !sheets.includes(n));
    assert.deepEqual(unexpected, [], `unexpected parts changed: ${unexpected.join(', ')}`);
    assert.deepEqual(sheets, ['xl/worksheets/sheet3.xml']);
  } finally { s.cleanup(); }
});
