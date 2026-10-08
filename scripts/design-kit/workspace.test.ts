import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDesignPackage } from './schema';
import { checkAcceptanceLedger } from './acceptance-ledger';
import { createDesignWorkspace, writeDraftMigration } from './workspace';

const roots: string[] = [];
const source = {
  studioVersion: '0.22.0',
  sourceDigest: 'a'.repeat(64),
  provenance: 'git-worktree',
  sources: [],
  commit: 'test-commit',
};
const template = { target: source, brief: { name: 'Starter', intent: 'Replace', limitations: [] } };
async function root() {
  const directory = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-workspace-test-')),
  );
  roots.push(directory);
  return directory;
}
afterEach(async () => {
  for (const directory of roots.splice(0)) {
    if (
      !path
        .resolve(directory)
        .startsWith(path.join(await fs.realpath(os.tmpdir()), 'ograf-workspace-test-'))
    )
      throw new Error('Unexpected cleanup target');
    await fs.rm(directory, { recursive: true, force: true });
  }
});
const MACHINE_PATH = /[a-zA-Z]:[\\/]/;
const SOURCE_DOCS = [
  'skills/ograf-authoring/SKILL.md',
  'design-kit/AUTHORING_PROTOCOL.md',
  'design-kit/CREATIVE_AGENT_PROMPT.md',
  'design-kit/DESIGN_REVIEW_CHECKLIST.md',
  'design-kit/BROWSER_PROBE.md',
  'design-kit/VISUAL_STRUCTURE_GUIDE.md',
  'design-kit/generated/source-lock.json',
];
/** Relative references (docs, wrapper, design file) an agent is told to read or run. */
const PORTABLE_REFERENCE = /(?:^|[\s`(])((?:\.{1,2}[\\/])*[\w][\w./-]*\.(?:md|mjs|json))/gm;
/** Wrapper stub that fails unless the advertised target resolves from the launch cwd. */
const WRAPPER_STUB = [
  "import fs from 'node:fs';",
  "import path from 'node:path';",
  "import { fileURLToPath } from 'node:url';",
  'const args = process.argv.slice(2);',
  "const flag = args.indexOf('--design');",
  'const target = args[flag === -1 ? 1 : flag + 1];',
  "if (typeof target !== 'string' || !fs.existsSync(path.resolve(process.cwd(), target))) {",
  '  console.error(`unresolved advertised target ${String(target)} from ${process.cwd()}`);',
  '  process.exit(2);',
  '}',
  "fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'receipt.json'), JSON.stringify({ cwd: process.cwd(), args }));",
  '',
].join('\n');

/** Real source-checkout files for every link the generator emits, so each link can be resolved. */
async function sourceDocs(repoRoot: string) {
  await fs.mkdir(repoRoot, { recursive: true });
  const root = await fs.realpath(repoRoot);
  const files = SOURCE_DOCS.map((relative) => path.join(root, relative));
  for (const file of files) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, `${path.basename(file)}\n`);
  }
  return {
    files: files.filter((file) => !file.includes(`${path.sep}generated${path.sep}`)),
    skill: path.join(root, 'skills/ograf-authoring/SKILL.md'),
  };
}
describe('local designer workspace', () => {
  it('writes migrated drafts only inside the repository and preserves user files', async () => {
    const repoRoot = await root();
    const outsideRoot = await root();
    const output = await writeDraftMigration({
      repoRoot,
      outputPath: 'draft.json',
      draft: { stage: 'starter' },
    });
    expect(JSON.parse(await fs.readFile(output, 'utf8'))).toEqual({ stage: 'starter' });
    await fs.writeFile(output, 'user edits');
    await expect(
      writeDraftMigration({ repoRoot, outputPath: 'draft.json', draft: {} }),
    ).rejects.toThrow();
    expect(await fs.readFile(output, 'utf8')).toBe('user edits');
    await expect(
      writeDraftMigration({
        repoRoot,
        outputPath: path.join(outsideRoot, 'escape.json'),
        draft: {},
      }),
    ).rejects.toThrow(/inside the repository/);
    expect(await fs.readdir(outsideRoot)).toEqual([]);
    await fs.symlink(
      outsideRoot,
      path.join(repoRoot, 'linked'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      writeDraftMigration({ repoRoot, outputPath: 'linked/escape.json', draft: {} }),
    ).rejects.toThrow(/inside the repository/);
    expect(await fs.readdir(outsideRoot)).toEqual([]);
  });
  it('creates local skill/tool guidance and refuses to overwrite an existing design', async () => {
    const repoRoot = await root();
    const docs = await sourceDocs(repoRoot);
    const result = await createDesignWorkspace({ repoRoot, name: 'scorebug', template, source });
    const design = JSON.parse(await fs.readFile(result.designFile, 'utf8'));
    expect(design.target).toEqual(source);
    expect(design.evidenceLedger).toBeDefined();
    expect(design.formatVersion).toBe(3);
    const ledger = JSON.parse(
      await fs.readFile(path.join(result.directory, 'evidence/acceptance-ledger.json'), 'utf8'),
    );
    expect(
      (await checkAcceptanceLedger({ repoRoot, ledger, ...source, inputPath: result.designFile }))
        .status,
    ).toBe('EVIDENCE_INTEGRITY_VERIFIED');
    await expect(
      checkAcceptanceLedger({
        repoRoot,
        ledger,
        ...source,
        inputPath: path.join(repoRoot, 'different.json'),
      }),
    ).rejects.toThrow('different design');
    expect(result.status).toBe('UNREVIEWED_STARTER');
    const guidance = await fs.readFile(path.join(result.directory, 'AGENTS.md'), 'utf8');
    expect(MACHINE_PATH.test(guidance)).toBe(false);
    expect(guidance.includes('\\')).toBe(false);
    const skillLink = path.relative(result.directory, docs.skill).split(path.sep).join('/');
    expect(guidance).toContain(skillLink);
    expect(await fs.realpath(path.resolve(result.directory, skillLink))).toBe(
      await fs.realpath(docs.skill),
    );
    await fs.writeFile(result.designFile, 'user edits');
    await expect(
      createDesignWorkspace({ repoRoot, name: 'scorebug', template, source }),
    ).rejects.toThrow();
    expect(await fs.readFile(result.designFile, 'utf8')).toBe('user edits');
  });
  it('adopts an existing folder that holds no scaffold and preserves its files', async () => {
    const repoRoot = await root();
    const mockup = path.join(repoRoot, 'design-workspaces/site-package/mockup/main.png');
    await fs.mkdir(path.dirname(mockup), { recursive: true });
    await fs.writeFile(mockup, 'mockup-bytes');
    const result = await createDesignWorkspace({
      repoRoot,
      name: 'site-package',
      template,
      source,
    });
    expect(result.status).toBe('UNREVIEWED_STARTER');
    expect(JSON.parse(await fs.readFile(result.designFile, 'utf8')).formatVersion).toBe(3);
    expect(await fs.readFile(mockup, 'utf8')).toBe('mockup-bytes');
    await expect(
      createDesignWorkspace({ repoRoot, name: 'site-package', template, source }),
    ).rejects.toThrow(/already contains|Refusing/);
  });
  it('refuses to adopt a linked folder', async () => {
    const repoRoot = await root();
    const outside = await root();
    await fs.mkdir(path.join(repoRoot, 'design-workspaces'), { recursive: true });
    await fs.symlink(
      outside,
      path.join(repoRoot, 'design-workspaces/escape'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      createDesignWorkspace({ repoRoot, name: 'escape', template, source }),
    ).rejects.toThrow(/linked project slot/);
  });
  it('scaffolds design and report roots in a separate projects monorepo while keeping guidance source-linked', async () => {
    const repoRoot = await root();
    const projectRoot = await root();
    const result = await createDesignWorkspace({
      repoRoot,
      projectRoot,
      name: 'external-project',
      template,
      source,
    });
    expect(result.directory).toBe(path.join(projectRoot, 'design-workspaces', 'external-project'));
    expect(await fs.readdir(repoRoot)).toEqual([]);
    const guidance = await fs.readFile(path.join(result.directory, 'AGENTS.md'), 'utf8');
    expect(MACHINE_PATH.test(guidance)).toBe(false);
    expect(guidance.includes('\\')).toBe(false);
    const skillLink = path
      .relative(result.directory, path.join(repoRoot, 'skills/ograf-authoring/SKILL.md'))
      .split(path.sep)
      .join('/');
    expect(guidance).toContain(skillLink);
    expect(guidance).toContain(
      path.relative(result.directory, projectRoot).split(path.sep).join('/'),
    );
    expect(guidance).toContain('design-workspaces/external-project/graphic.design.json');
    const ledger = JSON.parse(
      await fs.readFile(path.join(result.directory, 'evidence/acceptance-ledger.json'), 'utf8'),
    );
    expect(
      (
        await checkAcceptanceLedger({
          repoRoot: projectRoot,
          ledger,
          ...source,
          inputPath: result.designFile,
        })
      ).status,
    ).toBe('EVIDENCE_INTEGRITY_VERIFIED');
  });
  it('rejects path escape, Windows device names and stale source contracts', async () => {
    const repoRoot = await root();
    for (const name of ['../outside', 'C:\\outside', 'con', 'nested/design'])
      await expect(createDesignWorkspace({ repoRoot, name, template, source })).rejects.toThrow(
        /workspace name/,
      );
    await expect(
      createDesignWorkspace({
        repoRoot,
        name: 'valid',
        template,
        source: { ...source, sourceDigest: 'b'.repeat(64) },
      }),
    ).rejects.toThrow(/stale/);
    expect(await fs.readdir(repoRoot)).toEqual([]);
  });
  it('rejects a linked design-workspaces root without creating through it', async () => {
    const repoRoot = await root();
    const projectRoot = await root();
    const outside = await root();
    await fs.symlink(
      outside,
      path.join(projectRoot, 'design-workspaces'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      createDesignWorkspace({ repoRoot, projectRoot, name: 'blocked', template, source }),
    ).rejects.toThrow(/linked directory/);
    expect(await fs.readdir(outside)).toEqual([]);
  });
  it('advertises portable guidance whose links and wrapper commands resolve from a different cwd', async () => {
    for (const shape of ['source', 'sibling', 'nested'] as const) {
      const base = await root();
      const repoRoot = path.join(base, 'ograf-studio-dev');
      const projectsRoot =
        shape === 'source'
          ? repoRoot
          : path.join(base, shape === 'sibling' ? 'ograf-projects' : 'deep/nested/ograf-projects');
      await fs.mkdir(projectsRoot, { recursive: true });
      const docs = await sourceDocs(repoRoot);
      const wrapper = path.join(projectsRoot, 'tools/ograf.mjs');
      await fs.mkdir(path.dirname(wrapper), { recursive: true });
      await fs.writeFile(wrapper, WRAPPER_STUB);
      await fs.mkdir(path.join(projectsRoot, 'design-kit/reports'), { recursive: true });

      const name = 'portable-starter';
      const result = await createDesignWorkspace({
        repoRoot,
        projectRoot: projectsRoot,
        name,
        template,
        source,
      });
      const realProjects = await fs.realpath(projectsRoot);
      const workspace = await fs.realpath(result.directory);
      expect(workspace).toBe(path.join(realProjects, 'design-workspaces', name));

      const generated: Record<string, string> = {};
      for (const file of ['AGENTS.md', 'BRIEF.md']) {
        const text = await fs.readFile(path.join(workspace, file), 'utf8');
        generated[file] = text;
        expect(MACHINE_PATH.test(text), `${shape}/${file} pins a machine path`).toBe(false);
        expect(text.includes('\\'), `${shape}/${file} uses a backslash link`).toBe(false);
        const references = [...text.matchAll(PORTABLE_REFERENCE)].map((match) => match[1]!);
        expect(
          references.length,
          `${shape}/${file} advertises no resolvable reference`,
        ).toBeGreaterThan(1);
        for (const reference of references) {
          const from = /^(?:tools|design-workspaces)\//.test(reference) ? realProjects : workspace;
          await expect(
            fs.realpath(path.resolve(from, reference)),
            `${shape}/${file} reference ${reference}`,
          ).resolves.toBeTruthy();
        }
      }
      const agents = generated['AGENTS.md']!;
      const advertised = Object.values(generated).flatMap((text) =>
        [...text.matchAll(PORTABLE_REFERENCE)].map((match) => match[1]!),
      );
      for (const file of docs.files) {
        expect(advertised, `${shape} must link ${path.relative(workspace, file)}`).toContain(
          path.relative(workspace, file).split(path.sep).join('/'),
        );
      }
      for (const [label, target] of [
        ['studio source root', repoRoot],
        ['generated contracts', path.join(repoRoot, 'design-kit/generated')],
        ['projects root', projectsRoot],
        ['project reports root', path.join(projectsRoot, 'design-kit/reports')],
      ] as Array<[string, string]>) {
        const relative = path.relative(workspace, target).split(path.sep).join('/');
        expect(agents, `${shape} must reference the ${label} relatively`).toContain(relative);
        expect(await fs.realpath(path.resolve(workspace, relative))).toBe(
          await fs.realpath(target),
        );
      }

      // Run the advertised wrapper commands exactly as written, with the instruction's cwd.
      const commands = agents.match(/node tools\/ograf\.mjs [^\n`]+/g) ?? [];
      expect(commands.length, `${shape} advertises no wrapper command`).toBeGreaterThan(1);
      const elsewhere = await root();
      const before = process.cwd();
      try {
        process.chdir(elsewhere);
        for (const command of commands) {
          const [executable, wrapperArg, ...args] = command.trim().split(/\s+/);
          expect(executable).toBe('node');
          expect(wrapperArg).toBe('tools/ograf.mjs');
          const run = spawnSync(process.execPath, [path.join(realProjects, wrapperArg), ...args], {
            cwd: realProjects,
            encoding: 'utf8',
          });
          expect(run.status, `${shape}: ${command} -> ${run.stderr}`).toBe(0);
        }
        const wrongCwd = spawnSync(
          process.execPath,
          [wrapper, 'validate', `design-workspaces/${name}/graphic.design.json`],
          { cwd: elsewhere, encoding: 'utf8' },
        );
        expect(wrongCwd.status, 'the advertised projects-root cwd is load-bearing').not.toBe(0);
      } finally {
        process.chdir(before);
      }
      const receipt = JSON.parse(
        await fs.readFile(path.join(path.dirname(wrapper), 'receipt.json'), 'utf8'),
      );
      expect(receipt.cwd).toBe(realProjects);
    }
  });
});

it('requires v3 ledger pointer while preserving explicit legacy v2 parsing', async () => {
  const raw = JSON.parse(
    await fs.readFile(
      new URL('../../design-kit/templates/graphic.template.json', import.meta.url),
      'utf8',
    ),
  );
  expect(parseDesignPackage({ ...raw, formatVersion: 2 }).formatVersion).toBe(2);
  expect(() => parseDesignPackage({ ...raw, formatVersion: 3, evidenceLedger: undefined })).toThrow(
    /linked acceptance ledger/,
  );
  expect(
    parseDesignPackage({
      ...raw,
      formatVersion: 3,
      evidenceLedger: { schemaVersion: 1, path: 'evidence/acceptance-ledger.json' },
    }).formatVersion,
  ).toBe(3);
});
