// On the real sample workbook, in the installed project and through the installed skill's command:
// `import` writes a usable digest and fit-back map under `var/.sw-agentic-harness/`, `intake
// --extraction <json>` (a hand-made extraction, the shape a good extract agent would return from
// the digest) yields every requirement with the client's ids verbatim, and the heuristic behind
// `tokens --suggest` (`guessCoverageTokenMap`) lands on a full six-value coverage guess from the
// fit-back map's own recorded compliance tokens. The fixture workbook is asserted unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COVERAGE_KEYS, guessCoverageTokenMap } from '../lib/import-map.mjs';
import { parse } from '../lib/parse.mjs';
import { ANALYSIS, ROOT, SLUG, generated, importAndIntake, sampleAbs, sha256, state } from './helpers.mjs';

test('the fixture workbook is never modified by importing or intaking it', async () => {
  const before = sha256(sampleAbs);
  await importAndIntake(assert);
  assert.equal(sha256(sampleAbs), before);
});

test('import and intake write their files under var/.sw-agentic-harness/sw-tender-discovery-tool/, none into specs/', async () => {
  await importAndIntake(assert);
  for (const f of ['import-map.json', 'import-digest.md']) assert.ok(generated(f), `${f} was not written under ${state(SLUG)}`);
  assert.ok(fs.existsSync(path.join(ROOT, ANALYSIS)), 'the analysis document is user content and stays in specs/');
  const beside = fs.readdirSync(path.join(ROOT, 'specs')).filter(f => f.startsWith(SLUG) && f !== `${SLUG}-analysis.md` && f !== path.basename(sampleAbs));
  assert.deepEqual(beside, [], 'no generated file in specs/');
});

test('sample A: import -> intake yields 135 items (91/34/10), ids verbatim, no `_answer_key`-style column anywhere', async () => {
  const { intook } = await importAndIntake(assert);
  assert.match(intook.out, /^added: 135$/m);
  const doc = path.join(ROOT, ANALYSIS);
  const model = parse(fs.readFileSync(doc, 'utf8'), { path: doc });
  assert.deepEqual(model.errors, []);
  assert.equal(model.items.length, 135);
  assert.equal(model.items.filter(i => i.tab === 'Functional').length, 91);
  assert.equal(model.items.filter(i => i.tab === 'Non-functional').length, 34);
  assert.equal(model.items.filter(i => i.tab === 'Project & services').length, 10);
  // The client's own ids, verbatim (GEN-01, NFR-01, PRJ-01 style), not the generated `<prefix>-<n>` shape.
  assert.ok(model.items.every(i => /^[A-Z][A-Z0-9]*-\d+$/.test(i.id)));
  assert.equal(model.frontmatter.data.intake, 'confirmed');
  assert.doesNotMatch(fs.readFileSync(doc, 'utf8'), /_answer_key/);
});

test('sample A: every table\'s recorded compliance tokens (fit-back map) guess all six coverage values, none empty', async () => {
  await importAndIntake(assert);
  const map = JSON.parse(fs.readFileSync(generated('import-map.json'), 'utf8'));
  assert.equal(map.tables.length, 3);
  for (const t of map.tables) {
    assert.equal(t.tokens.coverage, undefined, 'RC-4 is decided at export time, never written here');
    const guess = guessCoverageTokenMap(t.tokens.compliance || []);
    for (const key of COVERAGE_KEYS) assert.ok(guess[key], `${t.key}: coverage token for "${key}" must not be empty`);
  }
});
