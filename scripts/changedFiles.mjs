import { execFileSync } from 'node:child_process';

// A change to one of these can make a file fail that the branch did not touch.
// The stylesheet decides how Prettier orders Tailwind classes.
const CHECK_SETUP = [
  'eslint.config.js',
  '.prettierrc',
  '.prettierignore',
  'pnpm-lock.yaml',
  'src/index.css',
];

/**
 * Every file in `root` that differs from `base`, committed or not, and that still exists. Null when
 * the lint or format setup changed too, because then every file needs a check.
 */
export function changedFiles(root, base) {
  // -z, because git otherwise quotes and escapes unusual names.
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);

  const untracked = git('ls-files', '-z', '--others', '--exclude-standard');
  const touched = [...git('diff', '-z', '--name-only', '--no-renames', base), ...untracked];
  if (touched.some((file) => CHECK_SETUP.includes(file))) return null;

  const deleted = git('diff', '-z', '--name-only', '--no-renames', '--diff-filter=D', base);
  return touched.filter((file) => !deleted.includes(file));
}
