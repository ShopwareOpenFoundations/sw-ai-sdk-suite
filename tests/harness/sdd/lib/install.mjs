// How the harness is installed for one agent in the project, and the facts that say so.
// Claude Code: installer (copies in .claude/skills) or plugin (skills from the plugin sw). Codex: installer only.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PLUGIN, SDD_SKILLS } from './stages.mjs';

const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const real = (p) => { try { return realpathSync(p); } catch { return p; } };

// pluginList is the parsed output of "claude plugin list --json" run in the project, or null when it is unavailable.
export function detectInstall({ root, agent, pluginList = null, home = homedir() }) {
    const lock = readJson(join(root, '.agents/sw-agentic-harness.lock'));
    const host = agent === 'codex' ? 'codex' : 'claude-code';
    const entry = lock?.agents?.[host];
    const lockMode = entry ? entry.mode ?? 'installer' : null;
    const skillsRel = agent === 'codex' ? '.agents/skills' : '.claude/skills';
    const copies = SDD_SKILLS.filter((s) => existsSync(join(root, skillsRel, s, 'SKILL.md')));
    const result = {
        mode: null, skillsDir: null, agentsDir: null, agentExt: agent === 'codex' ? '.toml' : '.md',
        harnessVersion: lock?.version ?? null, pluginVersion: null, disagreements: [],
        sources: { lock: lockMode, installerCopies: copies.length },
    };
    const installer = () => Object.assign(result, {
        mode: 'installer', skillsDir: join(root, skillsRel), agentsDir: join(root, agent === 'codex' ? '.codex/agents' : '.claude/agents'),
    });
    if (agent === 'codex') {
        if (copies.length) installer();
        if (lockMode && lockMode !== 'installer') result.disagreements.push('the lock records mode ' + lockMode + ' for Codex, which has only the installer mode');
        return result;
    }

    // enabledPlugins entries for the plugin named sw, whatever the marketplace; later files override earlier ones.
    const settings = {};
    for (const [name, path] of [['user', join(home, '.claude/settings.json')], ['project', join(root, '.claude/settings.json')], ['local', join(root, '.claude/settings.local.json')]]) {
        for (const [id, on] of Object.entries(readJson(path)?.enabledPlugins ?? {})) {
            if (id.split('@')[0] === PLUGIN) (settings[name] ??= {})[id] = on;
        }
    }
    const effective = Object.assign({}, settings.user, settings.project, settings.local);
    const listed = pluginList?.filter((p) => String(p.id ?? p.name).split('@')[0] === PLUGIN && (!p.projectPath || real(p.projectPath) === real(root))) ?? null;
    const plugin = listed?.find((p) => p.enabled && p.installPath) ?? null;
    result.sources.settings = settings;
    result.sources.pluginList = listed && listed.map((p) => ({ id: p.id, version: p.version, scope: p.scope, enabled: p.enabled }));

    if (plugin && (!copies.length || lockMode === 'plugin')) {
        Object.assign(result, { mode: 'plugin', skillsDir: join(plugin.installPath, 'skills'), agentsDir: join(plugin.installPath, 'agents'), pluginVersion: plugin.version ?? null });
    } else if (copies.length) installer();

    const d = result.disagreements;
    if (result.mode && lockMode && lockMode !== result.mode) d.push('the lock records mode ' + lockMode + ', the files say ' + result.mode);
    if (plugin && copies.length) d.push('the plugin sw is enabled and installer copies are present');
    if (result.mode === 'plugin' && Object.values(effective).length && !Object.values(effective).some(Boolean)) d.push('the settings disable the plugin sw, claude plugin list reports it enabled');
    if (!plugin && Object.values(effective).some(Boolean)) d.push('the settings enable the plugin sw, claude plugin list does not report it enabled for this project');
    if (pluginList === null) d.push('claude plugin list is not available');
    return result;
}
