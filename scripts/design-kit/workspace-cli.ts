import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createConnectedWorkspace, resolveConnectedWorkspace } from './connected-workspace';
import { sourceIdentity, kitDirectory, repo } from './kit';
import { DEFAULT_MCP_ENDPOINT } from './live-connection';
import { getProjectsRoot } from './project-root';

const [command, first, ...rest] = process.argv.slice(2);

async function main() {
  const current = await sourceIdentity();
  const lock = JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'generated/source-lock.json'), 'utf8'),
  );
  if (current.sourceDigest !== lock.sourceDigest || current.studioVersion !== lock.studioVersion)
    throw new Error('Design-kit source lock is stale. Review changes and regenerate the contract.');
  if (command === 'init') {
    if (!first || !rest[0] || (rest.length !== 1 && (rest.length !== 3 || rest[1] !== '--url')))
      throw new Error(
        'Usage: workspace-cli.ts init <name> <absolute-bootstrap-directory> [--url <local-MCP-URL>]',
      );
    const template = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'templates/graphic.template.json'), 'utf8'),
    );
    console.log(
      JSON.stringify(
        await createConnectedWorkspace({
          repoRoot: repo,
          projectRoot: await getProjectsRoot(repo),
          name: first,
          bootstrapDirectory: rest[0],
          endpoint: rest[2] ?? DEFAULT_MCP_ENDPOINT,
          template,
          source: { studioVersion: current.studioVersion, sourceDigest: current.sourceDigest },
        }),
        null,
        2,
      ),
    );
    return;
  }
  if (
    !first ||
    rest.length ||
    !['info', 'check-lock', 'diagnose', 'validate', 'apply'].includes(command ?? '')
  )
    throw new Error(
      'Usage: workspace-cli.ts info|check-lock|diagnose|validate|apply <binding.json>',
    );
  const resolved = await resolveConnectedWorkspace({
    bindingPath: path.resolve(first),
    repoRoot: repo,
    currentSource: current,
    sourceLock: lock,
  });
  if (command === 'info' || command === 'check-lock') {
    console.log(
      JSON.stringify(
        {
          status: 'SOURCE_AND_BINDING_MATCH',
          ...resolved,
          skill: path.join(repo, 'skills/ograf-authoring/SKILL.md'),
          kit: kitDirectory,
        },
        null,
        2,
      ),
    );
    return;
  }
  const args =
    command === 'diagnose'
      ? ['diagnose', '--url', resolved.endpoint, '--require', 'transport']
      : [
          command!,
          resolved.binding.designPath,
          ...(command === 'apply' ? ['--url', resolved.endpoint] : []),
        ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', path.join(repo, 'scripts/design-kit/cli.ts'), ...args],
      {
        cwd: repo,
        env: { ...process.env, OGRAF_PROJECTS_ROOT: resolved.projectsRoot },
        stdio: 'inherit',
        shell: false,
      },
    );
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`Workspace command terminated by ${signal}`));
      else {
        process.exitCode = code ?? 1;
        resolve();
      }
    });
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
