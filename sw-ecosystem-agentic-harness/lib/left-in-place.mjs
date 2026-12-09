// What `uninstall` found on disk that belongs to the project and stays: the
// `.gitignore` lines `sw-setup` writes by hand, the `tests/acceptance/` project
// and the wiki `sw-document-feature --setup` creates.
// Read-only; existing paths only.

import { readTextMaybe, abs, isDir } from './fsx.mjs';

// The lines `sw-setup` row 11 may have appended, each under a short owner comment.
export const GITIGNORE_LINES = [
  '/specs/.editor/',
  '/specs/.rfp/',
  'tests/acceptance/node_modules/',
  'tests/acceptance/.env',
  'tests/acceptance/test-results/',
  'var/verification-screenshots/',
];

/**
 * Read-only. Under `--scope user` the root is the home directory, not a
 * project, so the list is empty.
 */
export function leftInPlace({ root, scope }) {
  if (scope === 'user') return [];
  const items = [];
  const ignore = readTextMaybe(abs(root, '.gitignore'));
  const present = ignore ? GITIGNORE_LINES.filter((l) => ignore.text.split(/\r?\n/).some((x) => x.trim() === l)) : [];
  if (present.length) items.push({ kind: 'gitignore', path: '.gitignore', lines: present });
  if (isDir(abs(root, 'tests/acceptance'))) items.push({ kind: 'acceptance-tests', path: 'tests/acceptance/' });
  if (isDir(abs(root, 'docs/project-wiki'))) items.push({ kind: 'project-wiki', path: 'docs/project-wiki/' });
  return items;
}
