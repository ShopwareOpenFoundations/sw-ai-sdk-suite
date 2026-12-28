// Environment preconditions, checked before anything costs money. Each message names what the operator has to do.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { dockerWeb, sh, storefront } from './shopware.mjs';

const FILES = [
    ['harness lock', '.agents/sw-agentic-harness.lock', 'install the harness into the project (tests/harness/sdd/README.md, Before a run)'],
    ['Shopware vendor/', 'vendor/shopware/core/composer.json', 'run composer install in the project'],
    ['project wiki', 'docs/project-wiki/index.md', 'run npm run setup in tests/harness/sdd'],
];

export function preflight(root, agent) {
    const out = FILES.filter(([, p]) => !existsSync(join(root, p))).map(([n, p, fix]) => n + ' missing (' + p + '): ' + fix);
    const mcp = agent === 'codex' ? '.codex/config.toml' : '.mcp.json';
    if (!existsSync(join(root, mcp))) out.push('MCP config missing (' + mcp + '): run the installer for ' + agent + ' in the project');
    const service = dockerWeb(root) ? 'web' : 'database';
    const { code } = sh(root, 'docker', ['compose', 'exec', '-T', service, 'true'], { allowFail: true, timeoutMs: 30_000 });
    if (code !== 0) out.push('docker: ' + service + ' container not running: run docker compose up -d in the project');
    if (service === 'database') {
        const { out: http } = sh(root, 'curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '10', storefront(root)], { allowFail: true, timeoutMs: 20_000 });
        if (!/^[23]/.test(http.trim())) out.push('storefront not answering at ' + storefront(root) + ': run symfony server:start -d --port=8000 in the project');
    }
    return out;
}
