import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { resolveContext, inspectFiles, bootstrap } from './workspace-context.mjs';
import {
  autoprovisionProbeArgs,
  resolveProbeDesign,
  runPrepare,
  runStart,
  parsePrepareArgs,
  parseStartArgs,
} from './project-workflow.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'bootstrap') {
    if (args.length !== 2 || args[0] !== '--studio-source')
      throw new Error('Usage: bootstrap --studio-source <actual Studio checkout>');
    console.log(JSON.stringify(bootstrap(root, args[1]), null, 2));
  } else {
    const ctx = resolveContext(root);
    if (command === 'info') console.log(JSON.stringify(ctx, null, 2));
    else if (command === 'doctor') {
      if (args.some((a) => a !== '--live')) throw new Error('Usage: doctor [--live]');
      const files = inspectFiles(ctx);
      let live = { status: 'NOT_REQUESTED' };
      if (args.includes('--live')) {
        try {
          const endpoint = new URL(ctx.endpoint);
          if (!['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))
            throw new Error('Live doctor requires a loopback endpoint.');
          const response = await fetch(new URL('/health', endpoint), {
            signal: AbortSignal.timeout(3000),
          });
          if (!response.ok) throw new Error(`health HTTP ${response.status}`);
          const health = await response.json();
          const rootMatch =
            typeof health.workspaceRoot === 'string' &&
            path.resolve(health.workspaceRoot) === ctx.projectsRoot;
          const sourceMatch =
            typeof health.sourceRoot === 'string' &&
            path.resolve(health.sourceRoot) === ctx.studioSource;
          live = {
            status: !rootMatch
              ? 'MCP_ROOT_MISMATCH'
              : sourceMatch
                ? 'MCP_ROOT_MATCH'
                : 'MCP_SOURCE_MISMATCH',
            rootMatch,
            sourceMatch,
            editorConnected: health.editorConnected === true,
            health,
          };
        } catch (error) {
          live = { status: 'MCP_UNAVAILABLE', error: error.message };
        }
      }
      console.log(
        JSON.stringify(
          { projectsRoot: ctx.projectsRoot, studioSource: ctx.studioSource, files, live },
          null,
          2,
        ),
      );
      if (
        files.status !== 'FILES_READY' ||
        (args.includes('--live') && live.status !== 'MCP_ROOT_MATCH')
      )
        process.exitCode = 1;
    } else if (command === 'prepare' || command === 'start') {
      if (command === 'prepare') parsePrepareArgs(args);
      else parseStartArgs(args);
      const checks = inspectFiles(ctx);
      if (checks.status !== 'FILES_READY')
        throw new Error(`Source not ready: ${JSON.stringify(checks)}`);
      const result =
        command === 'prepare'
          ? await runPrepare({
              projectsRoot: ctx.projectsRoot,
              sourceRoot: ctx.studioSource,
              args,
              config: { ...ctx.config, endpoint: ctx.endpoint },
            })
          : await runStart({
              projectsRoot: ctx.projectsRoot,
              sourceRoot: ctx.studioSource,
              args,
              endpoint: ctx.endpoint,
            });
      console.log(JSON.stringify(result, null, 2));
      if (result.ready === false) process.exitCode = 1;
    } else {
      const checks = inspectFiles(ctx);
      if (checks.status !== 'FILES_READY')
        throw new Error(`Source not ready: ${JSON.stringify(checks)}`);
      const env = {
        ...process.env,
        OGRAF_PROJECTS_ROOT: ctx.projectsRoot,
        OGRAF_WORKSPACE_ROOT: ctx.projectsRoot,
        OGRAF_MCP_PATH: new URL(ctx.endpoint).pathname,
      };
      let script = 'scripts/design-kit/cli.ts';
      let forwarded;
      if (command === 'init') forwarded = ['init-workspace', ...args];
      else if (command === 'probe') {
        script = 'scripts/design-kit/probe-launcher.ts';
        forwarded = resolveProbeDesign({
          projectsRoot: ctx.projectsRoot,
          args: await autoprovisionProbeArgs({ projectsRoot: ctx.projectsRoot, args }),
        });
      } else if (
        [
          'check-lock',
          'validate',
          'diagnose',
          'apply',
          'check-evidence',
          'check-acceptance',
          'init-ledger',
        ].includes(command)
      )
        forwarded = [command, ...args];
      else
        throw new Error(
          'Usage: info|bootstrap --studio-source <path>|doctor [--live]|prepare|start|check-lock|init|validate|diagnose|apply|probe',
        );
      if (['diagnose', 'apply'].includes(command) && !forwarded.includes('--url'))
        forwarded.push('--url', ctx.endpoint);
      const result = spawnSync(
        process.execPath,
        ['--import', 'tsx', path.join(ctx.studioSource, script), ...forwarded],
        { cwd: ctx.studioSource, env, stdio: 'inherit' },
      );
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
