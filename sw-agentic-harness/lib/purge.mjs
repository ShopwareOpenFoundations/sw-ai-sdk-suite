// What `uninstall` deletes beyond the lock: the editors' skills and the tool
// state and temp files SW AH tools write. Whole directories, by fixed path —
// never `var/`, `specs/` or `docs/`, and nothing a project relies on.

import { removePath } from './fsx.mjs';
import { SKILL_DIR } from './hosts.mjs';

const EDITORS = ['sw-specs-editor', 'sw-tender-discovery-tool'];

const SKILL_DIRS = Object.values(SKILL_DIR);

const STATE = [
  'var/.sw-agentic-harness',     // Specs Editor, Tender Tool and sw-verify-feature state
];

/** Delete the purge paths that exist; return them, POSIX-relative. A path at or under a symlink is reported under `kept` and never touched. `--scope user` takes the editor skills only: the state paths are project-only. */
export function purge({ root, scope }) {
  const paths = SKILL_DIRS.flatMap((dir) => EDITORS.map((name) => `${dir}/${name}`));
  if (scope !== 'user') paths.push(...STATE);
  const purged = [];
  const errors = [];
  const kept = [];
  for (const rel of paths) {
    try {
      const result = removePath(root, rel, 'tree');
      if (result === 'kept') kept.push({ target: rel, reason: 'symlink — yours, not touched' });
      else if (result === 'removed') purged.push(rel);
    } catch (e) {
      errors.push({ target: rel, error: e.message });
    }
  }
  return { purged, kept, errors };
}
