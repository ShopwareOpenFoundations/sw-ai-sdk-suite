// Thin helpers around the project's stack: PHP in a Docker `web` service, or on the host with only the database in Docker (scripts/init-shopware-project.sh). Deterministic checks only, no LLM involved.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// The storefront as the project publishes it: APP_URL from .env.local, else .env.
export function storefront(root) {
    if (process.env.STOREFRONT_URL) return process.env.STOREFRONT_URL;
    for (const f of ['.env.local', '.env']) {
        const p = join(root, f);
        const m = existsSync(p) && readFileSync(p, 'utf8').match(/^APP_URL=["']?([^"'\s]+)/m);
        if (m) return m[1].replace(/\/$/, '');
    }
    return 'http://127.0.0.1:8000';
}

export function sh(root, cmd, args, { allowFail = false, timeoutMs = 20 * 60_000, env = {}, detached = false } = {}) {
    try {
        return { code: 0, out: execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...env }, detached }) };
    } catch (e) {
        if (!allowFail) throw new Error(`${cmd} ${args.join(' ')} failed:\n${e.stdout ?? ''}${e.stderr ?? ''}`);
        return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
    }
}

// KEY=value pairs of the project's .env.local.
function dotenvLocal(root) {
    const p = join(root, '.env.local');
    if (!existsSync(p)) return {};
    return Object.fromEntries([...readFileSync(p, 'utf8').matchAll(/^([A-Z0-9_]+)=["']?([^"'\n]*)["']?$/gm)].map((m) => [m[1], m[2]]));
}

// True when the project's compose file has a `web` service that runs PHP.
export function dockerWeb(root) {
    const f = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'].map((n) => join(root, n)).find((p) => existsSync(p));
    return Boolean(f) && /^\s+web:\s*$/m.test(readFileSync(f, 'utf8'));
}
export const web = (root, args, opts) => dockerWeb(root) ? sh(root, 'docker', ['compose', 'exec', '-T', 'web', ...args], opts) : sh(root, args[0], args.slice(1), opts);
// cache:clear and plugin commands need more than the stock 128M memory_limit of a host PHP; a failed cache:clear
// leaves a container that still points at a removed plugin, and every page then answers 500.
export const consoleCmd = (root, args, opts) => web(root, ['php', '-d', 'memory_limit=2G', 'bin/console', ...args], opts);

// Plugin directories under custom/static-plugins and custom/plugins, as project-relative paths.
export function pluginDirs(root) {
    const out = [];
    for (const base of ['custom/static-plugins', 'custom/plugins']) {
        if (!existsSync(join(root, base))) continue;
        for (const d of readdirSync(join(root, base))) if (existsSync(join(root, base, d, 'composer.json'))) out.push(join(base, d));
    }
    return out;
}

export function pluginInfo(root, dir) {
    const c = JSON.parse(readFileSync(join(root, dir, 'composer.json'), 'utf8'));
    const cls = c.extra?.['shopware-plugin-class'] ?? '';
    return { dir, package: c.name, name: cls.split('\\').pop() };
}

export function pluginState(root, name) {
    const { out } = consoleCmd(root, ['plugin:list', '--json'], { allowFail: true });
    try {
        const p = JSON.parse(out.slice(out.indexOf('['))).find((x) => x.name === name);
        return p ? { installed: Boolean(p.installedAt), active: Boolean(p.active) } : null;
    } catch { return null; }
}

export function phpunit(root, dir) {
    const cfg = ['phpunit.xml.dist', 'phpunit.xml'].map((f) => join(dir, f)).find((f) => existsSync(join(root, f)));
    if (!cfg) return { code: 1, out: `no phpunit config in ${dir}` };
    // On the host, PHPUnit reads only .env: the project's own .env.local (DATABASE_URL, APP_URL) is passed as environment.
    // Shopware integration tests need more than the stock 128M memory_limit of a host PHP.
    return web(root, ['php', '-d', 'memory_limit=2G', 'vendor/bin/phpunit', '-c', cfg, '--no-progress'], { allowFail: true, timeoutMs: 30 * 60_000, env: dockerWeb(root) ? {} : dotenvLocal(root) });
}

// The storefront HTML of one product detail page, fetched over HTTP like a visitor would.
export async function productPageHtml(root) {
    const { out } = sh(root, 'docker', ['compose', 'exec', '-T', 'database', 'mariadb', '-uroot', '-proot', '-N', '-e',
        "select seo_path_info from seo_url where route_name='frontend.detail.page' and is_canonical=1 and is_deleted=0 limit 1", 'shopware'], { allowFail: true });
    const path = out.trim().split('\n').pop();
    if (!path || /error/i.test(path)) return null;
    const url = storefront(root) + '/' + path;
    const res = await fetch(url);
    return { url, status: res.status, html: await res.text() };
}
