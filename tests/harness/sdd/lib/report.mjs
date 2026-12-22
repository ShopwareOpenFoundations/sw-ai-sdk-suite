// The run report in tests/harness/reports/, committed like the other harness checks.
// It holds results, cost or tokens and duration; no session ids, absolute paths or raw streams (those stay in .runs/).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../reports');

export function writeReport(agent, label, rows) {
    if (process.env.REPORT === '0' || !rows.length) return 'skipped';
    mkdirSync(DIR, { recursive: true });
    const date = new Date().toISOString().slice(0, 10);
    let name = date + '-sdd-' + agent + '-' + label + '.md';
    for (let i = 2; existsSync(join(DIR, name)); i++) name = date + '-sdd-' + agent + '-' + label + '-' + i + '.md';
    const usage = (r) => agent === 'codex' ? (r.tokens / 1e6).toFixed(2) + ' M tokens' : r.cost.toFixed(2) + ' USD';
    const pass = rows.every((r) => !r.failed.length);
    const lines = [
        '# SDD flow, ' + agent + ', ' + label,
        '',
        '- Date: ' + date,
        '- Model: ' + (process.env.MODEL || 'agent default'),
        '- Result: ' + (pass ? 'pass' : 'fail'),
        '- Cost: ' + (agent === 'codex' ? 'tokens as reported by Codex' : 'Claude Code total_cost_usd, the API list-price equivalent; nothing is charged on a subscription login'),
        '',
        '| Stage | Result | Outcome | Usage | Duration |',
        '| --- | --- | --- | --- | --- |',
        ...rows.map((r) => '| ' + r.stage + ' | ' + (r.failed.length ? 'fail: ' + r.failed.join('; ') : 'pass') + ' | ' + (r.summary ?? '') + ' | ' + usage(r) + ' | ' + Math.round(r.seconds / 60) + ' min |'),
        '',
    ];
    writeFileSync(join(DIR, name), lines.join('\n'));
    return 'tests/harness/reports/' + name;
}
