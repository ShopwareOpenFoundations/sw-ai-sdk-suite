// Puts a frozen stage input into the project and takes everything a run added out again.
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { consoleCmd, pluginDirs, pluginInfo, web } from './shopware.mjs';

function listFiles(dir, rel = '', acc = []) {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
        const r = join(rel, e.name);
        if (e.isDirectory()) listFiles(dir, r, acc); else acc.push(r);
    }
    return acc;
}

function installPlugins(root, dirs) {
    for (const dir of dirs) {
        const info = pluginInfo(root, dir);
        web(root, ['composer', 'require', info.package + ':*', '--no-interaction', '--no-scripts']);
        consoleCmd(root, ['plugin:refresh']);
        consoleCmd(root, ['plugin:install', '--activate', info.name]);
    }
    if (dirs.length) consoleCmd(root, ['cache:clear'], { allowFail: true });
}

// Copies the frozen input of a stage into the project; false when there is none.
export function installFixture(root, fixtures, stage) {
    const src = join(fixtures, 'after-0' + (stage.n - 1));
    if (!existsSync(src)) return false;
    const files = listFiles(src).filter((p) => !stage.fixtureExclude?.test(p));
    for (const p of files) { mkdirSync(dirname(join(root, p)), { recursive: true }); cpSync(join(src, p), join(root, p)); }
    installPlugins(root, [...new Set(files.filter((p) => p.startsWith('custom/')).map((p) => p.split('/').slice(0, 3).join('/')))]);
    return true;
}

// Every entry under the plugin folders, with or without a composer.json.
export function customFolders(root) {
    return ['custom/static-plugins', 'custom/plugins'].filter((b) => existsSync(join(root, b)))
        .flatMap((b) => readdirSync(join(root, b)).map((n) => join(b, n)));
}

// Plugin names composer.lock knows, which covers the plugins installed outside the custom folders.
function lockedPluginNames(root) {
    try {
        const lock = JSON.parse(readFileSync(join(root, 'composer.lock'), 'utf8'));
        return [...(lock.packages ?? []), ...(lock['packages-dev'] ?? [])]
            .map((p) => p.extra?.['shopware-plugin-class']?.split('\\').pop()).filter(Boolean);
    } catch { return []; }
}

// The plugins and folders of the project as they are at the start of a run.
export function startState(root) {
    const plugins = pluginDirs(root);
    const names = plugins.map((d) => { try { return pluginInfo(root, d).name; } catch { return null; } }).filter(Boolean);
    return { plugins, folders: customFolders(root), names: [...new Set([...names, ...lockedPluginNames(root)])] };
}

// Plugin folders the run added. A link the run created or retargeted is not a plugin of its own: the folder it
// points to is listed instead, if the run added that one too. ws is the snapshot from the start of the run.
export function addedPluginDirs(root, ws, dirsBefore) {
    const newLink = (d) => lstatSync(join(root, d)).isSymbolicLink() && ws.links.get(d)?.target !== readlinkSync(join(root, d));
    return pluginDirs(root).filter((d) => !dirsBefore.includes(d) && !newLink(d));
}

// Puts the project back: uninstall plugins the run added, restore every watched file, remove the folders the run
// created, re-sync composer. before: startState() of the start of the run. Every step runs whatever happens to the
// others; the failed ones are thrown together at the end.
// The restore's commands get their own process group: a second Ctrl-C must not kill them.
const RESTORE = {
    console: (root, args, opts) => consoleCmd(root, args, { ...opts, detached: true }),
    web: (root, args, opts) => web(root, args, { ...opts, detached: true }),
};

export function teardown(root, ws, before, run = RESTORE) {
    const failed = [];
    const attempt = (name, fn) => {
        try {
            const r = fn();
            if (r?.code) failed.push(name + ': exit ' + r.code);
            return r;
        } catch (e) { failed.push(name + ': ' + String(e.message ?? e).slice(0, 2000)); return null; }
    };
    const added = attempt('list new plugins', () => addedPluginDirs(root, ws, before.plugins)) ?? [];
    const uninstalled = new Set();
    for (const dir of added) {
        attempt('uninstall the plugin in ' + dir, () => {
            const { name } = pluginInfo(root, dir);
            // Uninstalling by this name would remove the data of the plugin that was there before.
            if (before.names.includes(name)) throw new Error('it carries the name ' + name + ' of a plugin that was there before: not uninstalled');
            if (uninstalled.has(name)) return null;
            uninstalled.add(name);
            return run.console(root, ['plugin:uninstall', name], { allowFail: true });
        });
    }
    const d = attempt('restore files', () => ws.restore());
    // A folder the run created goes entirely, including what the snapshot skips (node_modules, vendor, tool caches).
    const created = attempt('list new folders', () => customFolders(root).filter((f) => !before.folders.includes(f))) ?? [];
    for (const f of created) attempt('remove ' + f, () => rmSync(join(root, f), { recursive: true, force: true }));
    if (!d || [...d.added, ...d.modified, ...d.deleted].some((p) => p.startsWith('composer.'))) attempt('composer install', () => run.web(root, ['composer', 'install', '--no-interaction', '--no-scripts'], { allowFail: true }));
    if (added.length || created.length) {
        attempt('plugin:refresh', () => run.console(root, ['plugin:refresh'], { allowFail: true }));
        attempt('cache:clear', () => run.console(root, ['cache:clear'], { allowFail: true }));
    }
    if (failed.length) throw new Error('restore incomplete: ' + failed.join('; '));
}
