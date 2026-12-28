#!/usr/bin/env node
// Analysis: reads one evidence folder written by collect.mjs, applies the fixed rules, writes the result and the report.
// Exit code: 0 every flow check passes, 1 a flow check fails, 2 no failure but a flow check is unknown, or no analysis.
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { analyze } from './lib/analyze.mjs';
import { markdown, reportName } from './lib/report.mjs';

const SUITE = dirname(fileURLToPath(import.meta.url));
const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
if (positionals.length !== 1) { console.error('usage: node analyze.mjs <evidence folder> [--out <report folder>]'); process.exit(2); }

let result;
try { result = analyze(positionals[0]); } catch (e) { console.error(e.message); process.exit(2); }

const out = resolve(opt.out ?? join(SUITE, '../reports'));
mkdirSync(out, { recursive: true });
const name = join(out, reportName(result));
writeFileSync(name + '.json', JSON.stringify(result, null, 2) + '\n');
writeFileSync(name + '.md', markdown(result, basename(resolve(positionals[0]))));

console.log('flow: ' + result.flow);
for (const s of result.skills) console.log('  ' + s.skill + ': ' + s.rating);
console.log('  specs editor: ' + result.specsEditor);
for (const c of result.checks.filter((c) => c.kind === 'flow' && c.status !== 'pass')) console.log('  ' + c.status + ' ' + c.id + ': ' + c.reason);
console.log('quality notes: ' + result.checks.filter((c) => c.kind === 'quality' && c.status !== 'pass').length + '\nreport: ' + name + '.md');
process.exitCode = result.exitCode;
