// Environment preconditions. A failure here is an environment problem, not a flow defect.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { dockerWeb, sh, storefront } from './shopware.mjs';

const FILES = [
    ['harness lock', '.agents/sw-agentic-harness.lock', 'run sw-setup'],
    ['Shopware vendor/', 'vendor/shopware/core/composer.json', 'run composer install'],
    ['project wiki', 'docs/project-wiki/index.md', 'run sw-document-feature --setup'],
];

export function preflight(root, agentName = 'claude', { docker = true } = {}) {
    const out = FILES.filter(([, p]) => !existsSync(join(root, p))).map(([n, p, fix]) => n + ' missing (' + p + '): ' + fix);
    const mcp = agentName === 'codex' ? '.codex/config.toml' : '.mcp.json';
    if (!existsSync(join(root, mcp))) out.push('MCP config missing (' + mcp + '): run sw-setup');
    if (docker) {
        const service = dockerWeb(root) ? 'web' : 'database';
        const { code } = sh(root, 'docker', ['compose', 'exec', '-T', service, 'true'], { allowFail: true, timeoutMs: 30_000 });
        if (code !== 0) out.push('docker: ' + service + ' container not running: run docker compose up -d in shopware-project/');
        if (service === 'database') {
            const { out: http } = sh(root, 'curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '10', storefront(root)], { allowFail: true, timeoutMs: 20_000 });
            if (!/^[23]/.test(http.trim())) out.push('storefront not answering at ' + storefront(root) + ': run symfony server:start -d --port=8000 in shopware-project/');
        }
    }
    return out;
}
