// End-to-end proof, on the real sample, that `import` writes a usable digest and that
// `intake --extraction <json>` (a hand-made extraction fixture, the shape a good extract agent
// would return from that digest) yields every requirement, ids verbatim, and that `tokens --suggest`'s own heuristic (`guessCoverageTokenMap`)
// still lands on a full six-value coverage guess from the fit-back map's own recorded compliance
// tokens. Works on tmp copies; the tracked sample is never written to and its sha256 is
// asserted unchanged. Build contract `own-tabs-contract.md` §2/§4/§5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { COVERAGE_KEYS, guessCoverageTokenMap, readFitBack } from '../lib/import-map.mjs';
import { importSource } from '../lib/import-export.mjs';
import { intake } from '../lib/intake.mjs';
import { parse } from '../lib/parse.mjs';

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REAL_SPECS = path.join(HERE_DIR, '..', '..', '..', '..', 'specs');
const SAMPLE_A = path.join(REAL_SPECS, 'rfp-0001-hartmann-industriebedarf-replatforming.xlsx');
const EXTRACTION_A = JSON.parse(fs.readFileSync(path.join(HERE_DIR, 'fixtures', 'rfp-0001-extraction.json'), 'utf8'));

const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function host() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-samples-'));
  fs.mkdirSync(path.join(root, 'specs'), { recursive: true });
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  return { root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

/** Copies `real` into a tmp host under `specs/`, runs `import`, then `intake --extraction`. Never
 * touches the tracked sample. */
function importAndIntake(root, real, extraction) {
  const sourceAbs = path.join(root, 'specs', path.basename(real));
  fs.copyFileSync(real, sourceAbs);
  const { proposed } = importSource({ root, source: sourceAbs });
  const doc = path.join(root, 'specs', `${path.basename(sourceAbs, '.xlsx')}-analysis.md`);
  const r = intake({ root, doc, source: sourceAbs, extraction });
  return { sourceAbs, doc, r, proposed };
}

function assertAllSixTokensFilled(coverage, where) {
  for (const key of COVERAGE_KEYS) assert.ok(coverage[key], `${where}: coverage token for "${key}" must not be empty`);
}

// ---------------------------------------------------------------- sample sha256 unchanged

test('the tracked sample is never modified by importing or intaking it', () => {
  if (!fs.existsSync(SAMPLE_A)) { console.log('  (skipped — sample not present)'); return; }
  const beforeA = sha256(SAMPLE_A);
  const h1 = host();
  try { importAndIntake(h1.root, SAMPLE_A, EXTRACTION_A); } finally { h1.cleanup(); }
  assert.equal(sha256(SAMPLE_A), beforeA);
});

// ---------------------------------------------------------------- sample A (defect D)

test('sample A: import -> intake yields 135 items (91/34/10), ids verbatim, no `_answer_key`-style column anywhere', () => {
  if (!fs.existsSync(SAMPLE_A)) { console.log('  (skipped — sample A not present)'); return; }
  const h = host();
  try {
    const { doc, r } = importAndIntake(h.root, SAMPLE_A, EXTRACTION_A);
    assert.equal(r.added.length, 135);
    const model = parse(fs.readFileSync(doc, 'utf8'), { path: doc });
    assert.deepEqual(model.errors, []);
    assert.equal(model.items.length, 135);
    assert.equal(model.items.filter(i => i.tab === 'Functional').length, 91);
    assert.equal(model.items.filter(i => i.tab === 'Non-functional').length, 34);
    assert.equal(model.items.filter(i => i.tab === 'Project & services').length, 10);
    // The client's own ids, verbatim (GEN-01, NFR-01, PRJ-01 style) — not the generated
    // `<prefix>-<n>` shape.
    assert.ok(model.items.every(i => /^[A-Z][A-Z0-9]*-\d+$/.test(i.id)));
    assert.equal(model.frontmatter.data.intake, 'confirmed');
    assert.doesNotMatch(fs.readFileSync(doc, 'utf8'), /_answer_key/);
  } finally { h.cleanup(); }
});

test('sample A: every table\'s recorded compliance tokens (fit-back map) guess all six coverage values, none empty', () => {
  if (!fs.existsSync(SAMPLE_A)) { console.log('  (skipped — sample A not present)'); return; }
  const h = host();
  try {
    const { sourceAbs } = importAndIntake(h.root, SAMPLE_A, EXTRACTION_A);
    const map = readFitBack(h.root, sourceAbs);
    assert.equal(map.tables.length, 3);
    for (const t of map.tables) {
      assert.equal(t.tokens.coverage, undefined, 'RC-4 is decided at export time, never written here');
      assertAllSixTokensFilled(guessCoverageTokenMap(t.tokens.compliance || []), t.key);
    }
  } finally { h.cleanup(); }
});
