// Plumbing for the tests on the real sample workbook (`npm run test:installed`). They run in an
// installed Shopware project, not in a tmp copy: the project is `$SW_PROJECT` (set by
// `scripts/run-installed-tests.mjs`; default `shopware-project/` at the repository root), the
// workbook is the fixture copy `ah-rewire` left in its `specs/`, and every call goes through the
// command the installed `sw-discover-tender` skill names. Not matched by `*.test.mjs`.
//
// Importing this file fails the suite, with one message, when the project is not ready.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SAMPLE = 'rfp-0001-hartmann-industriebedarf-replatforming.xlsx';
export const SLUG = 'rfp-0001-hartmann-industriebedarf-replatforming';
export const EXTRACTION = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'test', 'fixtures', 'rfp-0001-extraction.json'), 'utf8'));

const SKILL = '.claude/skills/sw-discover-tender/SKILL.md';
const FIRST = 'run `scripts/init-shopware-project.sh` first (or `ah-rewire --target <folder>` for an existing project)';

function locate() {
  const root = path.resolve(process.env.SW_PROJECT || path.join(HERE, '..', '..', '..', 'shopware-project'));
  const need = (rel, what) => {
    if (!fs.existsSync(path.join(root, rel))) throw new Error(`test:installed needs an installed project at ${root}: ${what} (${rel}) is missing - ${FIRST}`);
  };
  if (!fs.existsSync(root)) throw new Error(`test:installed needs an installed project: ${root} does not exist - ${FIRST}`);
  need(`specs/${SAMPLE}`, 'the sample workbook fixture');
  need('.agents/sw-agentic-harness.lock', 'the harness lock');
  need(SKILL, 'the installed sw-discover-tender skill');
  const m = fs.readFileSync(path.join(root, SKILL), 'utf8').match(/\bnode (\S+) sw-tender-discovery-tool\b/);
  if (!m) throw new Error(`test:installed: ${SKILL} in ${root} does not call the tool through \`node <path> sw-tender-discovery-tool\` - ${FIRST}`);
  const cli = path.resolve(root, m[1]);
  if (!fs.existsSync(cli)) throw new Error(`test:installed: the command of ${SKILL} points at ${cli}, which does not exist - ${FIRST}`);
  return { root, cli };
}

export const { root: ROOT, cli: CLI } = locate();

/** Runs the installed skill's command from the project root. */
export function tender(args, input) {
  return new Promise(resolve => {
    const p = spawn(process.execPath, [CLI, 'sw-tender-discovery-tool', ...args], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => resolve({ code, out, err }));
    p.stdin.end(input);
  });
}

export const field = (out, key) => (out.match(new RegExp(`^${key}: (.*)$`, 'm')) || [])[1];
export const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** `<root>/var/.sw-agentic-harness/sw-tender-discovery-tool/<...parts>` */
export const state = (...parts) => path.join(ROOT, 'var', '.sw-agentic-harness', 'sw-tender-discovery-tool', ...parts);
/** Where the tool put the generated file `name` under the tender's state folder, or null. */
export function generated(name) {
  const walk = dir => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]) : [];
  return walk(state(SLUG)).find(f => path.basename(f) === name) || null;
}
export const sampleAbs = path.join(ROOT, 'specs', SAMPLE);
export const ANALYSIS = `specs/${SLUG}-analysis.md`;

/** Drops what an earlier run of these tests left for this tender, so each test starts from the fixture alone. */
export function reset() {
  fs.rmSync(path.join(ROOT, ANALYSIS), { force: true });
  fs.rmSync(state(SLUG), { recursive: true, force: true });
}

/** A scratch folder for the extraction and report JSON, outside the project. */
export function scratch(files) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'tender-installed-'));
  const paths = {};
  const add = (name, data) => { paths[name] = path.join(dir, name); fs.writeFileSync(paths[name], JSON.stringify(data)); };
  for (const [name, data] of Object.entries(files)) add(name, data);
  return { dir, paths, add, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** import, then intake from the hand-made extraction; both must succeed. Returns the intake output. */
export async function importAndIntake(assert) {
  reset();
  const s = scratch({ 'extraction.json': EXTRACTION });
  try {
    const imported = await tender(['import', '--source', `specs/${SAMPLE}`]);
    assert.equal(imported.code, 0, imported.out + imported.err);
    const intook = await tender(['intake', ANALYSIS, '--source', `specs/${SAMPLE}`, '--extraction', s.paths['extraction.json']]);
    assert.equal(intook.code, 0, intook.out + intook.err);
    return { imported, intook };
  } finally { s.cleanup(); }
}
