// Snapshot files before a run, report what changed, put everything back afterwards.
// A snapshot keeps the content of every file, so restore() undoes edits as well as additions.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const SKIP = new Set(['node_modules', 'vendor', '.git', '.runs', 'dist', 'public']);

function walk(root, rel, acc) {
    const abs = join(root, rel);
    if (!existsSync(abs)) return acc;
    if (!statSync(abs).isDirectory()) { acc.set(rel, readFileSync(abs)); return acc; }
    for (const e of readdirSync(abs)) if (!SKIP.has(e)) walk(root, join(rel, e), acc);
    return acc;
}

function read(root, paths) {
    const acc = new Map();
    for (const p of paths) walk(root, p, acc);
    return acc;
}

export function snapshot(root, paths) {
    const before = read(root, paths);
    return {
        // { added, modified, deleted }: paths relative to the project root.
        diff() {
            const now = read(root, paths);
            const added = [], modified = [], deleted = [];
            for (const [p, buf] of now) {
                if (!before.has(p)) added.push(p);
                else if (!before.get(p).equals(buf)) modified.push(p);
            }
            for (const p of before.keys()) if (!now.has(p)) deleted.push(p);
            return { added: added.sort(), modified: modified.sort(), deleted: deleted.sort() };
        },
        // The content of a path before the run, or undefined when it did not exist.
        original(p) { return before.get(p)?.toString(); },
        changed() { const d = this.diff(); return [...d.added, ...d.modified, ...d.deleted].sort(); },
        restore() {
            const d = this.diff();
            for (const p of d.added) rmSync(join(root, p), { force: true });
            for (const p of [...d.modified, ...d.deleted]) {
                mkdirSync(dirname(join(root, p)), { recursive: true });
                writeFileSync(join(root, p), before.get(p));
            }
            pruneEmptyDirs(root, paths);
            return d;
        },
    };
}

function pruneEmptyDirs(root, paths) {
    const prune = (abs) => {
        if (!existsSync(abs) || !statSync(abs).isDirectory()) return;
        for (const e of readdirSync(abs)) if (!SKIP.has(e)) prune(join(abs, e));
        if (readdirSync(abs).length === 0) rmSync(abs, { recursive: true, force: true });
    };
    for (const p of paths) {
        const abs = join(root, p);
        if (!existsSync(abs) || !statSync(abs).isDirectory()) continue;
        for (const e of readdirSync(abs)) if (!SKIP.has(e)) prune(join(abs, e));
    }
}

// Paths in changes that match none of the allowed patterns: used for "the skill only writes X" contracts.
export function outside(changes, allowed) {
    return changes.filter((p) => !allowed.some((re) => re.test(p)));
}

export { relative };
