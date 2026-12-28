// Snapshot files before a run, report what changed, put everything back afterwards.
// A snapshot keeps the content of every file, so restore() undoes edits as well as additions.
// A symbolic link is followed only when it was there, leading to the same place, when the run started: nothing is ever
// read, deleted or written through a link the run created or retargeted.
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

const SKIP = new Set(['node_modules', 'vendor', '.git', '.runs', 'dist', 'public']);

const gone = (e) => e.code === 'ENOENT' || e.code === 'ENOTDIR';
const lstat = (abs) => { try { return lstatSync(abs); } catch (e) { if (gone(e)) return null; throw e; } };

// Records the link at rel and says whether to go through it. trusted is null while the start of the run is being read.
function follow(root, rel, state, trusted) {
    const abs = join(root, rel);
    const link = { target: readlinkSync(abs), real: null };
    state.links.set(rel, link);
    try { link.real = realpathSync(abs); } catch (e) { if (!gone(e)) state.unreadable.add(rel); return false; }
    const start = trusted?.get(rel);
    return !trusted || (start?.target === link.target && start.real === link.real);
}

// One path into state: files with their content, links, directories, and what could not be read.
function walk(root, rel, state, trusted) {
    const abs = join(root, rel);
    try {
        let st = lstat(abs);
        if (!st) return;
        if (st.isSymbolicLink()) {
            if (!follow(root, rel, state, trusted)) return;
            st = statSync(abs);
        }
        if (st.isFile()) state.files.set(rel, { buf: readFileSync(abs), mode: st.mode });
        else if (st.isDirectory()) {
            state.dirs.add(rel);
            for (const e of readdirSync(abs)) if (!SKIP.has(e)) walk(root, join(rel, e), state, trusted);
        }
    } catch { state.unreadable.add(rel); }
}

function read(root, paths, trusted) {
    const state = { files: new Map(), links: new Map(), dirs: new Set(), unreadable: new Set() };
    for (const p of paths) {
        // A folder above a watched path can be a link too.
        const parts = p.split('/');
        const open = parts.slice(0, -1).every((_, i) => {
            const rel = join(...parts.slice(0, i + 1));
            try { return !lstat(join(root, rel))?.isSymbolicLink() || follow(root, rel, state, trusted); }
            catch { state.unreadable.add(rel); return false; }
        });
        if (open) walk(root, join(...parts), state, trusted);
    }
    return state;
}

// start: the snapshot taken before the run; without it, this snapshot is that one.
export function snapshot(root, paths, start) {
    const before = read(root, paths, start?.links ?? null);
    const trusted = start?.links ?? before.links;
    const now = () => read(root, paths, trusted);
    const had = (p) => before.files.has(p) || before.links.has(p);

    const diff = () => {
        const state = now();
        const added = [], modified = [], deleted = [];
        for (const p of new Set([...state.files.keys(), ...state.links.keys(), ...state.unreadable])) {
            if (!had(p) && !before.dirs.has(p)) added.push(p);
            else if (state.unreadable.has(p) || before.links.get(p)?.target !== state.links.get(p)?.target
                || (before.files.has(p) && state.files.has(p) && !before.files.get(p).buf.equals(state.files.get(p).buf))) modified.push(p);
        }
        for (const p of [...before.files.keys(), ...before.links.keys()]) {
            if (!state.files.has(p) && !state.links.has(p) && !state.unreadable.has(p) && !deleted.includes(p)) deleted.push(p);
        }
        return { added: added.sort(), modified: modified.sort(), deleted: deleted.sort() };
    };

    return {
        links: before.links,
        // What could not be read at the time of the snapshot, so it could not be restored from it.
        unreadable: [...before.unreadable].sort(),
        // { added, modified, deleted }: paths relative to the project root. A new link is one entry.
        diff,
        // The bytes of a file before the run, or undefined when there was none.
        original(p) { return before.files.get(p)?.buf; },
        // Every readable file that exists now.
        paths() { return [...now().files.keys()].sort(); },
        // Every path that could not be read now.
        unreadableNow() { return [...now().unreadable].sort(); },
        // One path that cannot be restored does not keep the others from being restored; all of them are thrown at the end.
        restore() {
            const d = diff();
            const failed = new Map();
            const attempt = (p, fn) => { try { fn(); } catch (e) { failed.set(p, e.code ?? e.message); } };

            // Links first, so that no file is deleted or written through a link the run made.
            for (const [p, link] of now().links) {
                if (before.links.get(p)?.target !== link.target) attempt(p, () => unlinkSync(join(root, p)));
            }
            for (const [p, link] of [...before.links].sort(([a], [b]) => a.split(sep).length - b.split(sep).length)) {
                attempt(p, () => {
                    const abs = join(root, p);
                    if (lstat(abs)?.isSymbolicLink() && readlinkSync(abs) === link.target) return;
                    rmSync(abs, { recursive: true, force: true });
                    mkdirSync(dirname(abs), { recursive: true });
                    symlinkSync(link.target, abs);
                });
            }

            const state = now();
            for (const p of new Set([...state.files.keys(), ...state.unreadable])) {
                if (!had(p) && !before.dirs.has(p)) attempt(p, () => rmSync(join(root, p), { force: true }));
            }
            for (const [p, file] of before.files) {
                if (state.files.get(p)?.buf.equals(file.buf)) continue;
                attempt(p, () => {
                    const abs = join(root, p);
                    if (lstat(abs)?.isSymbolicLink() && !before.links.has(p)) throw new Error('still a link');
                    mkdirSync(dirname(abs), { recursive: true });
                    if (state.unreadable.has(p)) chmodSync(abs, file.mode);
                    writeFileSync(abs, file.buf);
                });
            }
            for (const p of state.unreadable) if (before.dirs.has(p)) failed.set(p, 'unreadable folder');

            // The empty directories the run left go, deepest first; one that existed before stays, empty or not.
            const roots = new Set(paths.map((p) => join(p)));
            for (const p of [...now().dirs].sort((a, b) => b.length - a.length)) {
                if (!roots.has(p) && !before.dirs.has(p)) attempt(p, () => { if (!readdirSync(join(root, p)).length) rmdirSync(join(root, p)); });
            }
            if (failed.size) throw new Error('not restored: ' + [...failed].map(([p, why]) => p + ' (' + why + ')').join(', '));
            return d;
        },
    };
}

// Paths in changes that match none of the allowed patterns: used for "the skill only writes X" contracts.
export function outside(changes, allowed) {
    return changes.filter((p) => !allowed.some((re) => re.test(p)));
}
