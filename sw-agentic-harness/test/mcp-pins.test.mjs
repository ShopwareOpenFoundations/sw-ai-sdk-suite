// An org checklist blocks `npx` launchers without an exact version. Every MCP
// server this package registers names its package as `<name>@<x.y.z>`, in
// `package` and in `args`, and the installer's resolved entries carry the
// same string. See ah-prd-0015.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PKG_ROOT, mcpServers } from '../lib/content.mjs';

const servers = JSON.parse(readFileSync(join(PKG_ROOT, 'project', 'config', 'mcp-servers.json'), 'utf8')).servers;

const versionOf = (pkg) => pkg.slice(pkg.lastIndexOf('@') + 1);

test('every server package ends in an exact x.y.z version', () => {
  assert.ok(servers.length > 0);
  for (const s of servers) {
    const at = s.package.lastIndexOf('@');
    assert.ok(at > 0, `${s.name}: bare package name ${s.package}`);
    assert.match(versionOf(s.package), /^\d+\.\d+\.\d+$/, `${s.name}: ${s.package} is not pinned exactly`);
  }
});

test('args carries exactly the package string', () => {
  for (const s of servers) {
    assert.equal(s.args.filter((a) => a === s.package).length, 1, `${s.name}: args must hold ${s.package} once`);
    assert.equal(s.args.filter((a) => /@/.test(a)).length, 1, `${s.name}: args names another package`);
  }
});

for (const platform of ['linux', 'win32']) {
  test(`mcpServers() output on ${platform} carries the pinned package, never @latest`, () => {
    const out = mcpServers({ platform });
    assert.equal(out.length, servers.length);
    for (const s of servers) {
      const entry = out.find((e) => e.name === s.name);
      assert.ok(entry.args.includes(s.package), `${s.name}: ${s.package} missing from ${platform} args`);
      assert.ok(!entry.args.some((a) => a.includes('@latest')), `${s.name}: @latest on ${platform}`);
    }
  });
}
