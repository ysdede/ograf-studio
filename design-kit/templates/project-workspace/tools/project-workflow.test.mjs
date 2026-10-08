// Behavior regression tests for the prepare/start/probe workflow contract.
// Scope is observable boundaries only: reference bytes/provenance preservation, collision and
// overwrite refusal, projects-root resolution, portable relative links and missing resources.
// Generated wording, source text, forwarded wiring and default echoes are deliberately not
// asserted. Nothing here launches Studio services or the browser runtime.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  assertWorkspaceName,
  buildSourceInvocation,
  discoverMockupFolder,
  parsePrepareArgs,
  parseStartArgs,
  relativizeGeneratedRefs,
  repoPath,
  resolveBinding,
  resolveMockupInputs,
  resolvePrepareSlot,
  resolveProbeDesign,
  runPrepare,
  runStart,
  stageLocalRouting,
  stageReferences,
} from './project-workflow.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const DRIVE_PATH = /[a-zA-Z]:[\\/]/;

/**
 * Machine-absolute paths anywhere in a parsed manifest. Parsing first is deliberate: a raw JSON
 * regex can miss an escaped separator and would not distinguish structure from wording.
 */
function machinePathsIn(value, trail = []) {
  if (typeof value === 'string')
    return DRIVE_PATH.test(value) ? [[...trail, value].join(' = ')] : [];
  if (Array.isArray(value))
    return value.flatMap((item, index) => machinePathsIn(item, [...trail, String(index)]));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([key, item]) => machinePathsIn(item, [...trail, key]));
  return [];
}

/** Every fixture root is registered for cleanup so failures cannot leak temp trees. */
async function tempRoot(t) {
  const dir = await fsp.mkdtemp(path.join(fs.realpathSync.native(os.tmpdir()), 'ograf-workflow-'));
  t.after(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
  });
  return dir;
}

async function writeFixture(file, bytes) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, bytes);
  return file;
}

/** Sibling layout: <root>/ograf-projects (P) and <root>/ograf-studio-dev (DEV). */
async function siblingLayout(t) {
  const root = await tempRoot(t);
  const projectsRoot = path.join(root, 'ograf-projects');
  const sourceRoot = path.join(root, 'ograf-studio-dev');
  await fsp.mkdir(projectsRoot, { recursive: true });
  await fsp.mkdir(sourceRoot, { recursive: true });
  return {
    root,
    projectsRoot,
    sourceRoot,
    projectDir: path.join(projectsRoot, 'design-workspaces', 'sf-102'),
  };
}

test('parsePrepareArgs collects repeat --mockup flags and validates options', () => {
  const parsed = parsePrepareArgs([
    'sf-102',
    '--mockup',
    'mockups/SF-102/a.png',
    '--mockup',
    'b.png',
    '--restart-mcp',
  ]);
  assert.equal(parsed.slug, 'sf-102');
  assert.deepEqual(parsed.mockups, ['mockups/SF-102/a.png', 'b.png']);
  assert.equal(parsed.restartMcp, true);
  assert.equal(parsed.require, 'certification');
  assert.equal(parsePrepareArgs(['x', '--require', 'editor']).require, 'editor');
  assert.equal(parsePrepareArgs(['x', '--require', 'transport']).require, 'transport');
  assert.throws(() => parsePrepareArgs(['x', '--require', 'bogus']), /--require must be/);
  assert.throws(() => parsePrepareArgs(['x', 'y']), /exactly one project name/);
  assert.throws(() => parsePrepareArgs(['x', '--nope']), /Unknown option --nope/);
  assert.throws(() => parsePrepareArgs(['x', '--mockup']), /requires a value/);
  assert.throws(() => parsePrepareArgs([]), /Usage: prepare/);
  assert.throws(() => parsePrepareArgs(['--mockup', 'a.png']), /Usage: prepare/);
});

test('parseStartArgs validates options and rejects unknown flags', () => {
  assert.deepEqual(parseStartArgs([]), {
    restartMcp: false,
    require: 'certification',
    endpoint: undefined,
  });
  assert.deepEqual(
    parseStartArgs([
      '--restart-mcp',
      '--require',
      'transport',
      '--url',
      'http://127.0.0.1:4318/mcp',
    ]),
    {
      restartMcp: true,
      require: 'transport',
      endpoint: 'http://127.0.0.1:4318/mcp',
    },
  );
  assert.throws(() => parseStartArgs(['--require', 'nope']), /--require must be/);
  assert.throws(() => parseStartArgs(['surprise']), /Unknown option surprise/);
});

test('assertWorkspaceName rejects unsafe names the scaffold would refuse later', () => {
  assert.equal(assertWorkspaceName('sf-102_a'), 'sf-102_a');
  for (const bad of ['SF-102', 'has space', '', 'con', 'LPT1', 'trailing/', '../escape'])
    assert.throws(() => assertWorkspaceName(bad), /lowercase project name/);
});

test('repoPath and resolveBinding never depend on process cwd', async (t) => {
  const { projectsRoot, sourceRoot } = await siblingLayout(t);
  assert.equal(repoPath(projectsRoot, sourceRoot), '../ograf-studio-dev');
  assert.equal(
    repoPath(projectsRoot, path.join(projectsRoot, 'mockups', 'a.png')),
    'mockups/a.png',
  );
  assert.equal(resolveBinding(projectsRoot, '../ograf-studio-dev'), sourceRoot);
  assert.equal(resolveBinding(projectsRoot, '.', 'ignored'), projectsRoot);
  assert.equal(resolveBinding(projectsRoot, undefined, '.'), projectsRoot);
  const absoluteRoot =
    process.platform === 'win32' ? 'D:/elsewhere/absolute-root' : '/elsewhere/absolute-root';
  assert.equal(resolveBinding(projectsRoot, absoluteRoot), path.resolve(absoluteRoot));

  const before = process.cwd();
  try {
    process.chdir(fs.realpathSync.native(os.tmpdir()));
    assert.equal(resolveBinding(projectsRoot, '../ograf-studio-dev'), sourceRoot);
  } finally {
    process.chdir(before);
  }
});

test('resolveProbeDesign resolves a relative --design against the projects root, not cwd', async (t) => {
  const { projectsRoot } = await siblingLayout(t);
  const relative = 'design-workspaces/sf-102/graphic.design.json';
  assert.deepEqual(
    resolveProbeDesign({ projectsRoot, args: ['--design', relative, '--certify'] }),
    ['--design', path.join(projectsRoot, relative), '--certify'],
  );
  const absolute = path.resolve(projectsRoot, relative);
  assert.deepEqual(resolveProbeDesign({ projectsRoot, args: ['--design', absolute] }), [
    '--design',
    absolute,
  ]);
  assert.deepEqual(resolveProbeDesign({ projectsRoot, args: ['--frames', '120'] }), [
    '--frames',
    '120',
  ]);
  assert.deepEqual(resolveProbeDesign({ projectsRoot, args: ['--design'] }), ['--design']);

  const before = process.cwd();
  try {
    process.chdir(fs.realpathSync.native(os.tmpdir()));
    assert.deepEqual(resolveProbeDesign({ projectsRoot, args: ['--design', relative] }), [
      '--design',
      path.join(projectsRoot, relative),
    ]);
  } finally {
    process.chdir(before);
  }
});

test('resolveMockupInputs resolves projects-root-relative and absolute paths with provenance', async (t) => {
  const root = await tempRoot(t);
  const relative = await writeFixture(
    path.join(root, 'mockups', 'SF-102', 'board one.png'),
    Buffer.from('alpha'),
  );
  const absolute = await writeFixture(
    path.join(root, 'elsewhere', 'board-two.png'),
    Buffer.from('beta'),
  );
  const inputs = resolveMockupInputs(root, ['mockups/SF-102/board one.png', absolute]);
  assert.equal(inputs.length, 2);
  assert.equal(inputs[0].name, 'board one.png');
  assert.equal(inputs[0].copiedFrom, 'mockups/SF-102/board one.png');
  assert.equal(inputs[0].sourcePath, fs.realpathSync(relative));
  assert.equal(inputs[1].copiedFrom, 'elsewhere/board-two.png');
  assert.equal(inputs[0].bytes, 5);
});

test('resolveMockupInputs refuses missing files, empty files and name collisions', async (t) => {
  const root = await tempRoot(t);
  await writeFixture(path.join(root, 'a', 'same.png'), Buffer.from('one'));
  await writeFixture(path.join(root, 'b', 'same.png'), Buffer.from('two'));
  await writeFixture(path.join(root, 'c', 'ok.png'), Buffer.from('fine'));
  await writeFixture(path.join(root, 'd', 'empty.png'), Buffer.alloc(0));
  const cases = [
    ['missing.png', /not found/],
    ['d/empty.png', /is empty/],
  ];
  for (const [input, expected] of cases)
    assert.throws(() => resolveMockupInputs(root, [input]), expected);
  assert.throws(
    () => resolveMockupInputs(root, ['a/same.png', 'b/same.png']),
    /collide on same\.png/,
  );
  assert.throws(() => resolveMockupInputs(root, ['c/ok.png', 'c/ok.png']), /collide on ok\.png/);
});

test('resolveMockupInputs expands folders recursively, skips hidden entries and refuses empty folders', async (t) => {
  const root = await tempRoot(t);
  await writeFixture(path.join(root, 'boards', 'nested', '00.png'), Buffer.from('zero'));
  await writeFixture(path.join(root, 'boards', '10.png'), Buffer.from('ten'));
  await writeFixture(path.join(root, 'boards', '.DS_Store'), Buffer.from('junk'));
  await writeFixture(path.join(root, 'a', 'same.png'), Buffer.from('one'));
  await writeFixture(path.join(root, 'b', 'same.png'), Buffer.from('two'));
  await fsp.mkdir(path.join(root, 'empty-boards'), { recursive: true });
  const inputs = resolveMockupInputs(root, ['boards']);
  assert.deepEqual(inputs.map((input) => path.basename(input.sourcePath)).sort(), [
    '00.png',
    '10.png',
  ]);
  assert.equal(
    inputs.every((input) => input.bytes > 0 && input.name !== '.DS_Store'),
    true,
  );
  assert.throws(() => resolveMockupInputs(root, ['empty-boards']), /contains no files/);
  assert.throws(() => resolveMockupInputs(root, ['a', 'b']), /collide on same\.png/);
});

test('resolvePrepareSlot adopts an uninitialized folder and leaves its files untouched', async (t) => {
  const root = await tempRoot(t);
  const fresh = resolvePrepareSlot(root, 'fresh');
  assert.equal(fresh.adopted, false);
  assert.equal(fresh.directory, path.join(root, 'design-workspaces', 'fresh'));

  const stagedDir = path.join(root, 'design-workspaces', 'staged');
  const mockup = await writeFixture(
    path.join(stagedDir, 'mockup', 'main.png'),
    Buffer.from('board'),
  );
  const staged = resolvePrepareSlot(root, 'staged');
  assert.equal(staged.adopted, true);
  assert.equal(staged.directory, stagedDir);
  assert.equal(await fsp.readFile(mockup, 'utf8'), 'board');
});

test('resolvePrepareSlot refuses initialized, non-directory and linked slots', async (t) => {
  const root = await tempRoot(t);
  const initialized = path.join(root, 'design-workspaces', 'live');
  await writeFixture(path.join(initialized, 'graphic.design.json'), Buffer.from('{}'));
  assert.throws(() => resolvePrepareSlot(root, 'live'), /already initialized/);
  assert.equal(await fsp.readFile(path.join(initialized, 'graphic.design.json'), 'utf8'), '{}');

  await writeFixture(path.join(root, 'design-workspaces', 'file-slot'), Buffer.from('x'));
  assert.throws(() => resolvePrepareSlot(root, 'file-slot'), /not a directory/);

  await fsp.mkdir(path.join(root, 'outside'), { recursive: true });
  await fsp.symlink(
    path.join(root, 'outside'),
    path.join(root, 'design-workspaces', 'escape'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  assert.throws(() => resolvePrepareSlot(root, 'escape'), /linked project slot/);

  assert.throws(() => resolvePrepareSlot(root, 'Bad Name'), /lowercase project name/);
});

test('discoverMockupFolder lists mockup files and root-level images in deterministic order', async (t) => {
  const { projectsRoot, projectDir } = await siblingLayout(t);
  await writeFixture(path.join(projectDir, 'mockup', '10.png'), Buffer.from('ten'));
  await writeFixture(path.join(projectDir, 'mockup', 'main.png'), Buffer.from('main'));
  await writeFixture(path.join(projectDir, 'mockup', '.hidden.png'), Buffer.from('hidden'));
  await writeFixture(path.join(projectDir, '00.png'), Buffer.from('root'));
  await writeFixture(path.join(projectDir, 'notes.txt'), Buffer.from('text'));
  assert.deepEqual(discoverMockupFolder(projectsRoot, projectDir), [
    'design-workspaces/sf-102/mockup/main.png',
    'design-workspaces/sf-102/00.png',
    'design-workspaces/sf-102/mockup/10.png',
  ]);
  assert.deepEqual(
    discoverMockupFolder(projectsRoot, path.join(projectsRoot, 'design-workspaces', 'missing')),
    [],
  );
});

test('stageReferences copies exact bytes and records portable sha256 provenance', async (t) => {
  const { projectsRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(path.join(projectDir, 'assets'), { recursive: true });
  const original = Buffer.from('reference board bytes \u00e7\u00f6\u015f');
  const source = await writeFixture(
    path.join(projectsRoot, 'mockups', 'SF-102', 'board 1.png'),
    original,
  );
  const inputs = resolveMockupInputs(projectsRoot, ['mockups/SF-102/board 1.png']);
  assert.equal(inputs[0].sourcePath, fs.realpathSync(source));

  const staged = await stageReferences({
    projectDir,
    inputs,
    now: new Date('2026-10-06T00:00:00.000Z'),
  });
  assert.equal(
    staged.referencesDir,
    await fsp.realpath(path.join(projectDir, 'assets', 'references')),
  );
  const copied = await fsp.readFile(path.join(staged.referencesDir, 'board 1.png'));
  assert.equal(sha256(copied), sha256(original));
  assert.equal(copied.byteLength, original.byteLength);

  const manifestText = await fsp.readFile(staged.manifestPath, 'utf8');
  const manifest = JSON.parse(manifestText);
  assert.equal(manifest.project, 'sf-102');
  assert.equal(manifest.entries.length, 1);
  assert.equal(manifest.entries[0].name, 'board 1.png');
  assert.equal(manifest.entries[0].sha256, sha256(original));
  assert.equal(manifest.entries[0].bytes, original.byteLength);
  assert.equal(manifest.entries[0].path, 'design-workspaces/sf-102/assets/references/board 1.png');
  assert.equal(manifest.entries[0].provenance.requestedAs, 'mockups/SF-102/board 1.png');
  assert.equal(manifest.entries[0].provenance.copiedFrom, 'mockups/SF-102/board 1.png');
  assert.equal(manifest.entries[0].provenance.withinProjectsRoot, true);
  assert.equal(manifest.entries[0].provenance.role, 'supplied-reference-original');
  assert.equal('sourcePath' in manifest.entries[0].provenance, false);
  assert.deepEqual(machinePathsIn(manifest), [], 'manifest must not persist machine paths');
});

test('stageReferences marks references supplied from outside the projects root', async (t) => {
  const { root, projectsRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(path.join(projectDir, 'assets'), { recursive: true });
  const original = Buffer.from('external board bytes');
  const outside = await writeFixture(path.join(root, 'external', 'board.png'), original);
  const inputs = resolveMockupInputs(projectsRoot, [outside]);
  assert.equal(inputs[0].copiedFrom, undefined);
  const staged = await stageReferences({ projectDir, inputs });
  const copied = await fsp.readFile(path.join(staged.referencesDir, 'board.png'));
  assert.equal(sha256(copied), sha256(original));
  assert.equal(copied.byteLength, original.byteLength);
  const entry = staged.manifest.entries[0];
  assert.equal(entry.provenance.withinProjectsRoot, false);
  assert.equal(entry.provenance.copiedFrom, null);
  assert.equal(entry.provenance.requestedAs, 'board.png');
  assert.equal(entry.provenance.role, 'external-supplied-reference-original');
  assert.equal(entry.name, 'board.png');
  assert.equal(entry.sha256, sha256(original));
  const manifest = JSON.parse(await fsp.readFile(staged.manifestPath, 'utf8'));
  assert.deepEqual(
    machinePathsIn(manifest),
    [],
    'external manifest must not persist machine paths',
  );
});

test('stageReferences keeps an absolute in-root path portable', async (t) => {
  const { projectsRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(path.join(projectDir, 'assets'), { recursive: true });
  const absolute = await writeFixture(
    path.join(projectsRoot, 'mockups', 'nested', 'board.png'),
    Buffer.from('nested bytes'),
  );
  const inputs = resolveMockupInputs(projectsRoot, [absolute]);
  assert.equal(inputs[0].copiedFrom, 'mockups/nested/board.png');
  const staged = await stageReferences({ projectDir, inputs });
  const entry = staged.manifest.entries[0];
  assert.equal(entry.provenance.requestedAs, 'mockups/nested/board.png');
  assert.equal(entry.provenance.role, 'supplied-reference-original');
  assert.deepEqual(machinePathsIn(JSON.parse(await fsp.readFile(staged.manifestPath, 'utf8'))), []);
});

test('stageReferences refuses to overwrite a pre-existing reference file', async (t) => {
  const root = await tempRoot(t);
  const projectDir = path.join(root, 'design-workspaces', 'sf-102');
  const existing = path.join(projectDir, 'assets', 'references', 'board.png');
  await writeFixture(existing, Buffer.from('already here'));
  const source = await writeFixture(
    path.join(root, 'mockups', 'board.png'),
    Buffer.from('supplied'),
  );
  await assert.rejects(
    () => stageReferences({ projectDir, inputs: resolveMockupInputs(root, [source]) }),
    /Refusing to overwrite existing reference/,
  );
  assert.equal(await fsp.readFile(existing, 'utf8'), 'already here');
});

test('stageReferences with no mockups fabricates no references', async (t) => {
  const root = await tempRoot(t);
  const projectDir = path.join(root, 'design-workspaces', 'bare');
  await fsp.mkdir(path.join(projectDir, 'assets'), { recursive: true });
  const staged = await stageReferences({ projectDir, inputs: [] });
  assert.deepEqual(staged.manifest.entries, []);
  assert.deepEqual((await fsp.readdir(staged.referencesDir)).sort(), [
    'MANIFEST.json',
    'README.md',
  ]);
});

test('relativizeGeneratedRefs rewrites legacy absolute source refs to resolvable forward-slash links', async (t) => {
  const { projectsRoot, sourceRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(projectDir, { recursive: true });
  const skill = await writeFixture(
    path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md'),
    Buffer.from('skill'),
  );
  const protocol = await writeFixture(
    path.join(sourceRoot, 'design-kit', 'AUTHORING_PROTOCOL.md'),
    Buffer.from('protocol'),
  );
  const checklist = await writeFixture(
    path.join(sourceRoot, 'design-kit', 'DESIGN_REVIEW_CHECKLIST.md'),
    Buffer.from('checklist'),
  );
  const forwardSource = sourceRoot.split(path.sep).join('/');
  await fsp.writeFile(
    path.join(projectDir, 'AGENTS.md'),
    `Read ${path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md')} and ${forwardSource}/design-kit/AUTHORING_PROTOCOL.md.\nRoot: ${projectsRoot}.\n`,
  );
  await fsp.writeFile(
    path.join(projectDir, 'BRIEF.md'),
    `Checklist: ${path.join(sourceRoot, 'design-kit', 'DESIGN_REVIEW_CHECKLIST.md')}\nUnrelated: ${projectsRoot}-archive/keep.txt\n`,
  );

  const rewritten = await relativizeGeneratedRefs({ projectDir, projectsRoot, sourceRoot });
  assert.deepEqual(rewritten.sort(), ['AGENTS.md', 'BRIEF.md']);

  const agents = await fsp.readFile(path.join(projectDir, 'AGENTS.md'), 'utf8');
  assert.equal(DRIVE_PATH.test(agents), false);
  assert.equal(agents.includes('\\'), false);
  const links = [...agents.matchAll(/[\w./-]+\.md/g)].map((match) => match[0]);
  assert.equal(links.length, 2);
  assert.equal(fs.realpathSync(path.resolve(projectDir, links[0])), fs.realpathSync(skill));
  assert.equal(fs.realpathSync(path.resolve(projectDir, links[1])), fs.realpathSync(protocol));

  const brief = await fsp.readFile(path.join(projectDir, 'BRIEF.md'), 'utf8');
  assert.equal(
    brief.includes(`${projectsRoot}-archive/keep.txt`),
    true,
    'longer sibling path must not be rewritten',
  );
  assert.equal(brief.includes(path.join(sourceRoot, 'design-kit')), false);
  const briefLink = /[\w./-]+DESIGN_REVIEW_CHECKLIST\.md/.exec(brief)[0];
  assert.equal(fs.realpathSync(path.resolve(projectDir, briefLink)), fs.realpathSync(checklist));
});

test('relativizeGeneratedRefs leaves portable generated guidance byte-identical', async (t) => {
  const { projectsRoot, sourceRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(projectDir, { recursive: true });
  const text =
    'Read ../../../ograf-studio-dev/skills/ograf-authoring/SKILL.md\n' +
    'Run helpers from the projects root (../.. relative to this workspace), for example ' +
    '`node tools/ograf.mjs validate design-workspaces/sf-102/graphic.design.json`.\n';
  await fsp.writeFile(path.join(projectDir, 'AGENTS.md'), text);
  assert.deepEqual(await relativizeGeneratedRefs({ projectDir, projectsRoot, sourceRoot }), []);
  assert.equal(await fsp.readFile(path.join(projectDir, 'AGENTS.md'), 'utf8'), text);
});

test('stageLocalRouting writes project-local configs and routers that resolve to canonical skills', async (t) => {
  const { projectsRoot, sourceRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(projectDir, { recursive: true });
  const canonicalAuthoring = await writeFixture(
    path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md'),
    Buffer.from('authoring'),
  );
  const canonicalWorkflow = await writeFixture(
    path.join(projectsRoot, '.agents', 'skills', 'ograf-project-workflow', 'SKILL.md'),
    Buffer.from('workflow'),
  );
  const bootstrap = await writeFixture(
    path.join(projectsRoot, 'tools', 'mcp-bootstrap.mjs'),
    Buffer.from('// bridge\n'),
  );
  const local = await stageLocalRouting({ projectDir, projectsRoot, sourceRoot });

  // The MCP config must point at the shared bootstrap through the projects root, not an absolute pin.
  const omp = JSON.parse(await fsp.readFile(path.join(projectDir, '.omp', 'mcp.json'), 'utf8'));
  const ompArgs = omp.mcpServers['ograf-studio'].args;
  assert.equal(ompArgs.length, 1);
  assert.equal(path.isAbsolute(ompArgs[0]), false);
  assert.equal(fs.realpathSync(path.resolve(projectDir, ompArgs[0])), fs.realpathSync(bootstrap));
  const codex = await fsp.readFile(path.join(projectDir, '.codex', 'config.toml'), 'utf8');
  assert.equal(DRIVE_PATH.test(codex), false);
  assert.equal(codex.includes(ompArgs[0]), true);
  assert.equal(local.mcpConfigs.omp, 'design-workspaces/sf-102/.omp/mcp.json');

  assert.equal(
    local.routers.every((router) => !path.isAbsolute(router.link)),
    true,
  );
  for (const discovery of ['.agents/skills', '.omp/skills']) {
    for (const [name, canonical] of [
      ['ograf-authoring', canonicalAuthoring],
      ['ograf-project-workflow', canonicalWorkflow],
    ]) {
      const routerDir = path.join(projectDir, ...discovery.split('/'), name);
      const text = await fsp.readFile(path.join(routerDir, 'SKILL.md'), 'utf8');
      const link = (text.match(/\.\.?[\w./-]*\.md/) ?? [])[0];
      assert.equal(
        typeof link,
        'string',
        'router must reference its canonical skill by relative path',
      );
      assert.equal(path.isAbsolute(link), false);
      assert.equal(link.includes('\\'), false);
      assert.equal(fs.realpathSync(path.resolve(routerDir, link)), fs.realpathSync(canonical));
      assert.equal(DRIVE_PATH.test(text), false);
    }
  }
});

test('stageLocalRouting refuses to overwrite existing project config', async (t) => {
  const { projectsRoot, sourceRoot, projectDir } = await siblingLayout(t);
  await writeFixture(
    path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md'),
    Buffer.from('authoring'),
  );
  await writeFixture(
    path.join(projectsRoot, '.agents', 'skills', 'ograf-project-workflow', 'SKILL.md'),
    Buffer.from('workflow'),
  );
  await writeFixture(path.join(projectDir, '.omp', 'mcp.json'), Buffer.from('{"mine":true}'));
  await assert.rejects(
    () => stageLocalRouting({ projectDir, projectsRoot, sourceRoot }),
    /Refusing to overwrite existing project file/,
  );
  assert.equal(
    await fsp.readFile(path.join(projectDir, '.omp', 'mcp.json'), 'utf8'),
    '{"mine":true}',
  );
});

test('stageLocalRouting fails closed when a canonical skill is missing', async (t) => {
  const { projectsRoot, sourceRoot, projectDir } = await siblingLayout(t);
  await fsp.mkdir(projectDir, { recursive: true });
  await writeFixture(
    path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md'),
    Buffer.from('authoring'),
  );
  await assert.rejects(
    () => stageLocalRouting({ projectDir, projectsRoot, sourceRoot }),
    /Canonical skill for router ograf-project-workflow is missing/,
  );
});

test('the wrapper route derives absolute cwd/env roots and refuses relative ones', async (t) => {
  const { projectsRoot, sourceRoot } = await siblingLayout(t);
  const elsewhere = await tempRoot(t);
  const before = process.cwd();
  try {
    process.chdir(elsewhere);
    const invocation = buildSourceInvocation({
      sourceRoot,
      projectsRoot,
      forwarded: ['validate', 'design-workspaces/sf-102/graphic.design.json'],
    });
    assert.equal(invocation.cwd, path.resolve(sourceRoot));
    assert.equal(
      invocation.script,
      path.join(path.resolve(sourceRoot), 'scripts/design-kit/cli.ts'),
    );
    assert.equal(invocation.env.OGRAF_PROJECTS_ROOT, path.resolve(projectsRoot));
    assert.equal(invocation.env.OGRAF_WORKSPACE_ROOT, path.resolve(projectsRoot));
    assert.throws(
      () => buildSourceInvocation({ sourceRoot: 'relative-source', projectsRoot }),
      /absolute paths/,
    );
    assert.throws(
      () => buildSourceInvocation({ sourceRoot, projectsRoot: 'relative-projects' }),
      /absolute paths/,
    );
    await assert.rejects(
      () => runPrepare({ projectsRoot: 'relative-projects', sourceRoot, args: ['sf-102'] }),
      /absolute paths/,
    );
    await assert.rejects(
      () => runStart({ projectsRoot, sourceRoot: 'relative-source', args: [] }),
      /absolute paths/,
    );
  } finally {
    process.chdir(before);
  }
});
