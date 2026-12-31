// The Markdown form of an analysis result. No session ids, absolute paths or raw streams: those stay in the evidence folder.
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/</g, '&lt;');
const where = (e) => e ? e.file + (e.line ? ':' + e.line : '') + (e.toolCallId ? ' ' + e.toolCallId : '') : '';
const table = (checks) => checks.length ? ['| Check | Status | Reason | Evidence |', '| --- | --- | --- | --- |',
    ...checks.map((c) => '| ' + [c.id, c.status, c.reason.slice(0, 240), where(c.evidence)].map(cell).join(' | ') + ' |')] : ['None.'];

export function reportName(result) {
    const at = result.run.startedAt ?? '';
    const label = result.run.scope === 'chain' ? 'chain' : 'stage-' + result.run.stages.join('-');
    return at.slice(0, 10) + '-sdd-' + result.run.agent + '-' + label + '-' + at.slice(11, 19).replace(/:/g, '');
}

export function markdown(result, evidenceName) {
    const r = result.run, m = result.installMode;
    const flow = result.checks.filter((c) => c.kind === 'flow'), quality = result.checks.filter((c) => c.kind === 'quality');
    const minutes = r.startedAt && r.endedAt ? Math.round((Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 60000) + ' min' : 'unknown';
    const usage = r.agent === 'codex' ? (r.tokens === null ? 'unknown' : (r.tokens / 1e6).toFixed(2) + ' M tokens')
        : (r.costUsd === null ? 'unknown' : r.costUsd.toFixed(2) + ' USD (Claude Code total_cost_usd, the API list-price equivalent)');
    const src = m.sources ?? {};
    return [
        '# SDD flow, ' + r.agent + ', ' + (r.scope === 'chain' ? 'chain' : 'stage ' + r.stages.join(', ')),
        '',
        '- Date: ' + (r.startedAt ?? '').slice(0, 10),
        '- Flow: ' + result.flow,
        '- Install mode: ' + (m.mode ?? 'unknown') + ' (files before the run: ' + (m.detected ?? 'none') + ', session: ' + (m.observed ?? 'not reported') + ')',
        '- Install facts: lock ' + (src.lock ?? 'none') + ', installer copies ' + (src.installerCopies ?? 'unknown') + ', enabledPlugins ' + cell(JSON.stringify(src.settings ?? {})) + ', claude plugin list ' + cell(JSON.stringify(src.pluginList ?? null)),
        ...(m.observed === 'both' ? ['- **Both copies were loaded**: the session had the installer copies (sw-*) and the plugin skills (sw:sw-*). The prompts called the ' + (m.detected === 'plugin' ? 'plugin skills' : 'installer copies') + ', so this run does not test the plugin installation.'] : []),
        ...m.disagreements.map((d) => '- Install sources disagree: ' + d),
        '- Agent CLI: ' + (r.cliVersion ?? 'unknown') + ', model: ' + (r.model ?? 'unknown'),
        '- Shopware: ' + (r.shopwareVersion ?? 'unknown') + ', harness: ' + (r.harnessVersion ?? 'unknown') + (r.pluginVersion ? ', plugin: ' + r.pluginVersion : ''),
        '- Repository commit: ' + (r.commit ?? 'unknown').slice(0, 10) + (r.commitDirty ? ' with uncommitted changes' : ''),
        '- Usage: ' + usage + ', duration: ' + minutes,
        '- Evidence: .runs/' + evidenceName + ' (local, not committed; the paths below are relative to it)',
        ...(result.fullPluginChain ? [] : ['- Not a full chain run against a plugin installation: the ratings below do not say whether the skills work as a plugin.']),
        '',
        '## Skills',
        '',
        '| Skill | Rating | Rounds (answered questions) |',
        '| --- | --- | --- |',
        ...result.skills.map((s) => '| ' + s.skill + ' | ' + s.rating + ' | ' + (s.rounds.map((x) => x.round + (x.answers.length ? ' (' + x.answers.join(' ') + ')' : '')).join(', ') || 'not run') + ' |'),
        '',
        'Specs editor: ' + result.specsEditor,
        '',
        '## Flow checks',
        '',
        'Only these decide the result.',
        '',
        ...table(flow),
        '',
        '## Quality notes',
        '',
        'Artefact quality: written down here, not fixed by this suite. They never change the result.',
        '',
        ...table(quality),
        '',
        '## Failed calls',
        '',
        'Every failed skill, sub-agent and KB call, also when a later one worked. The flow checks above decide the result.',
        '',
        ...(result.failedCalls.length ? ['| Stage | Round | Call | Reason | Evidence |', '| --- | --- | --- | --- | --- |',
            ...result.failedCalls.map((c) => '| ' + [c.stage, c.round, c.kind + ' ' + (c.name ?? 'unknown'), c.reason.slice(0, 240), where(c.evidence)].map(cell).join(' | ') + ' |')] : ['None.']),
        '',
        ...(result.collectionErrors.length ? ['## Collection errors', '', ...result.collectionErrors.map((e) => '- ' + cell(e.step) + ': ' + cell(e.error)), ''] : []),
    ].join('\n');
}
