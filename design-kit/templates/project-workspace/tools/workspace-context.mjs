import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
export const required = {
  skill: 'skills/ograf-authoring/SKILL.md',
  authoringProtocol: 'design-kit/AUTHORING_PROTOCOL.md',
  creativePrompt: 'design-kit/CREATIVE_AGENT_PROMPT.md',
  externalProjectsGuide: 'design-kit/EXTERNAL_PROJECTS_GUIDE.md',
  qualityWorkflow: 'design-kit/OUTPUT_QUALITY_WORKFLOW.md',
  sourceLock: 'design-kit/generated/source-lock.json',
  cli: 'scripts/design-kit/cli.ts',
};
export function resolveContext(root, { env = process.env, sourceOverride } = {}) {
  root = fs.realpathSync(root);
  const config = JSON.parse(fs.readFileSync(path.join(root, 'ograf-projects.json'), 'utf8'));
  const localFile = path.join(root, 'ograf-projects.local.json');
  const local = fs.existsSync(localFile) ? JSON.parse(fs.readFileSync(localFile, 'utf8')) : {};
  const sourceValue =
    sourceOverride ?? env.OGRAF_STUDIO_SOURCE ?? local.studioSource ?? config.studioSource;
  if (typeof sourceValue !== 'string' || !sourceValue.trim())
    throw new Error('Missing Studio binding. Run bootstrap --studio-source <actual checkout>.');
  // Accept either separator, so a binding written on another OS still resolves here.
  const lexical = path.resolve(root, sourceValue.replace(/\\/g, '/'));
  if (!fs.existsSync(lexical))
    throw new Error(
      `Studio source missing: ${lexical}. Run bootstrap --studio-source <actual checkout>.`,
    );
  const source = fs.realpathSync(lexical);
  if (!fs.statSync(source).isDirectory()) throw new Error('Studio binding must be a directory.');
  const entrypoints = Object.fromEntries(
    Object.entries(required).map(([k, v]) => [k, path.join(source, v)]),
  );
  for (const [key, file] of Object.entries(entrypoints))
    if (!fs.existsSync(file) || !fs.statSync(file).isFile())
      throw new Error(`Customized Studio missing ${key}: ${file}`);
  return {
    config,
    studioSource: source,
    projectsRoot: root,
    entrypoints,
    endpoint: config.endpoint ?? 'http://127.0.0.1:4318/mcp',
    binding: sourceOverride
      ? 'explicit'
      : env.OGRAF_STUDIO_SOURCE
        ? 'environment'
        : local.studioSource
          ? 'local'
          : 'repository',
  };
}
export function inspectFiles(ctx) {
  const lock = JSON.parse(fs.readFileSync(ctx.entrypoints.sourceLock, 'utf8'));
  if (!Array.isArray(lock.sources) || !lock.sources.length)
    throw new Error('Source lock has no source inventory.');
  const drift = [];
  for (const item of lock.sources) {
    const f = path.resolve(ctx.studioSource, item.file);
    const rel = path.relative(ctx.studioSource, f);
    if (rel.startsWith('..') || path.isAbsolute(rel))
      throw new Error('Source-lock path escapes Studio.');
    const exists = fs.existsSync(f);
    const actual = exists ? createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null;
    if (actual !== item.sha256) drift.push({ path: item.file, expected: item.sha256, actual });
  }
  const dependency = path.join(ctx.studioSource, 'node_modules/tsx/package.json');
  const dependencyReady = fs.existsSync(dependency);
  const expected = ctx.config.expectedSourceDigest;
  const baselineMatch = !expected || expected === lock.sourceDigest;
  return {
    status: drift.length || !dependencyReady || !baselineMatch ? 'REPAIR_REQUIRED' : 'FILES_READY',
    studioVersion: lock.studioVersion,
    sourceDigest: lock.sourceDigest,
    expectedSourceDigest: expected ?? null,
    baselineMatch,
    checkedLockFiles: lock.sources.length,
    drift,
    dependencyReady,
    scope:
      'Checks lock-listed source bytes, expected baseline and tsx. Also run check-lock for the full current source inventory; file readiness is not visual or runtime acceptance.',
  };
}
export function bootstrap(root, source) {
  const ctx = resolveContext(root, { sourceOverride: source });
  const checks = inspectFiles(ctx);
  if (checks.status !== 'FILES_READY')
    throw new Error(`Source not ready; no local binding written: ${JSON.stringify(checks)}`);
  // Store the relative binding with forward slashes. A backslash path written on Windows is a
  // single literal filename on Linux, so the same projects root could not be used from both.
  const relative = path.relative(ctx.projectsRoot, ctx.studioSource) || '.';
  fs.writeFileSync(
    path.join(ctx.projectsRoot, 'ograf-projects.local.json'),
    JSON.stringify({ studioSource: relative.split(path.sep).join('/') }, null, 2) + '\n',
  );
  const generated = path.join(ctx.projectsRoot, '.ograf');
  fs.mkdirSync(generated, { recursive: true });
  fs.writeFileSync(
    path.join(generated, 'agent-context.md'),
    '# Current physical OGraf entrypoints\n\nOpen these as filesystem files, not through skill URI traversal.\n\n' +
      Object.entries(ctx.entrypoints)
        .map(([k, v]) => `- ${k}: ${v}`)
        .join('\n') +
      '\n\nProjects: ' +
      ctx.projectsRoot +
      '\nSource digest: ' +
      checks.sourceDigest +
      '\n',
  );
  return { ...ctx, ...checks };
}
