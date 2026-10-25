import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export function installSkillHook() {
  try {
    execFileSync('git', ['rev-parse', '--git-dir'], { cwd: root, stdio: 'pipe' });
  } catch {
    return;
  }
  // Relative hook paths survive checkout relocation and shared Git worktrees.
  const desired = '.githooks';
  let current = '';
  try {
    current = execFileSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root })
      .toString()
      .trim();
  } catch {
    /* A checkout without custom hooks is expected. */
  }
  if (current === desired || current === '.githooks') return;
  if (current) {
    let managed = false;
    try {
      managed = readFileSync(resolve(root, current, 'pre-push'), 'utf8').includes(
        'OGRAF_AUTHORING_SKILL_GUARD',
      );
    } catch {
      /* Missing/custom hooks remain user-owned. */
    }
    if (!managed)
      throw new Error(
        'Existing custom Git hooks were preserved. Chain the skill --check-push command in your pre-push hook before building.',
      );
  }
  execFileSync('git', ['config', '--local', 'core.hooksPath', desired], { cwd: root });
  console.log('Installed the skill archive pre-push guard.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  installSkillHook();
