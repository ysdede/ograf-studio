import { access, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AuthoringSession } from '@ograf-editor/authoring-core';
import {
  createProject,
  isProjectSourcePath,
  migrateProject,
  type Project,
} from '@ograf-editor/scene-model';

export class AuthoringWorkspace {
  readonly root: string;
  readonly sessions = new Map<string, AuthoringSession>();

  constructor(
    root = process.env.OGRAF_WORKSPACE_ROOT ?? fileURLToPath(new URL('../../../', import.meta.url)),
  ) {
    this.root = resolve(root);
    this.sessions.set('editor', new AuthoringSession(createProject(), 'editor'));
  }

  /** Create a design workspace using the canonical, source-locked design-kit scaffold. */
  async bootstrapDesignWorkspace(name: string) {
    if (
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name) ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name)
    ) {
      throw new Error('Use a simple lowercase workspace name (letters, numbers, hyphens).');
    }
    const sourceRoot = await realpath(
      process.env.OGRAF_STUDIO_SOURCE ?? fileURLToPath(new URL('../../../', import.meta.url)),
    ).catch(() => {
      throw new Error(
        'OGraf design-workspace bootstrap requires a full source checkout. Set OGRAF_STUDIO_SOURCE to the reviewed source repository; the standalone server bundle does not include the design kit.',
      );
    });
    const required = [
      'scripts/design-kit/kit.ts',
      'scripts/design-kit/workspace.ts',
      'design-kit/generated/source-lock.json',
      'design-kit/templates/graphic.template.json',
      'skills/ograf-authoring/SKILL.md',
      'design-kit/AUTHORING_PROTOCOL.md',
      'design-kit/CREATIVE_AGENT_PROMPT.md',
      'design-kit/DESIGN_REVIEW_CHECKLIST.md',
    ];
    try {
      await Promise.all(required.map((file) => access(join(sourceRoot, file))));
    } catch {
      throw new Error(
        `OGraf design-workspace bootstrap could not find the complete source authoring kit under ${sourceRoot}. Use the source checkout or set OGRAF_STUDIO_SOURCE to it.`,
      );
    }
    const projectsRoot = await realpath(this.root);
    if (relative(sourceRoot, projectsRoot) === '') {
      throw new Error(
        'Design-workspace bootstrap requires a separate projects root. Set OGRAF_WORKSPACE_ROOT to your projects directory before starting MCP.',
      );
    }

    // Resolve and verify the current source contract before the scaffold can write anything.
    try {
      const kit = await import(pathToFileURL(join(sourceRoot, 'scripts/design-kit/kit.ts')).href);
      const current = await kit.sourceIdentity();
      const lock = JSON.parse(
        await readFile(join(sourceRoot, 'design-kit/generated/source-lock.json'), 'utf8'),
      );
      if (
        current.sourceDigest !== lock.sourceDigest ||
        current.studioVersion !== lock.studioVersion
      ) {
        throw new Error(
          'OGraf authoring source lock is stale. Review source changes and regenerate the design-kit snapshot before bootstrapping.',
        );
      }
      const template = JSON.parse(
        await readFile(join(sourceRoot, 'design-kit/templates/graphic.template.json'), 'utf8'),
      );
      const scaffold = await import(
        pathToFileURL(join(sourceRoot, 'scripts/design-kit/workspace.ts')).href
      );
      const created = await scaffold.createDesignWorkspace({
        repoRoot: sourceRoot,
        projectRoot: projectsRoot,
        name,
        template,
        source: current,
      });
      return {
        ...created,
        status: 'UNREVIEWED_STARTER' as const,
        sourceRoot,
        projectsRoot,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        message.includes('stale') ||
        message.includes('workspace name') ||
        message.includes('linked directory') ||
        message.includes('Starter template') ||
        message.includes('already exists')
      )
        throw error;
      throw new Error(
        `OGraf design-workspace bootstrap needs the source development runtime and canonical authoring kit: ${message}`,
      );
    }
  }

  list(): Array<{ sessionId: string; revision: number; projectName: string; valid: boolean }> {
    return [...this.sessions.values()].map((session) => {
      const snapshot = session.snapshot();
      return {
        sessionId: session.id,
        revision: session.revision,
        projectName: snapshot.project.name,
        valid: snapshot.validation.valid,
      };
    });
  }

  get(sessionId = 'editor'): AuthoringSession {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Unknown authoring session "${sessionId}".`);
    return session;
  }

  create(sessionId: string, project: Project = createProject()): AuthoringSession {
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(sessionId)) {
      throw new Error('sessionId may contain only letters, numbers, dot, underscore, and hyphen.');
    }
    if (this.sessions.has(sessionId)) throw new Error(`Session "${sessionId}" already exists.`);
    const session = new AuthoringSession(project, sessionId);
    this.sessions.set(sessionId, session);
    return session;
  }

  delete(sessionId: string): void {
    if (sessionId === 'editor') throw new Error('The live editor session cannot be deleted.');
    if (!this.sessions.delete(sessionId)) {
      throw new Error(`Unknown authoring session "${sessionId}".`);
    }
  }

  setEditorProject(project: Project, reason?: string): AuthoringSession {
    const session = this.get('editor');
    session.replaceExternal(project, reason);
    return session;
  }

  initializeEditorProject(project: Project): AuthoringSession {
    const session = this.get('editor');
    session.initializeExternal(project);
    return session;
  }

  resolveAllowedPath(input: string): string {
    if (!input.trim()) throw new Error('A non-empty path is required.');
    const target = resolve(this.root, input);
    const rel = relative(this.root, target);
    if (rel === '' || rel === '.')
      throw new Error('The workspace root itself is not a file target.');
    if (rel.startsWith('..') || isAbsolute(rel)) {
      throw new Error(`Path must remain inside the configured workspace root: ${this.root}`);
    }
    return target;
  }

  async open(sessionId: string, inputPath: string): Promise<AuthoringSession> {
    if (!isProjectSourcePath(inputPath)) {
      throw new Error('Editable project input must use .ogs or a legacy .ogeproj extension.');
    }
    const project = migrateProject(
      JSON.parse(await readFile(this.resolveAllowedPath(inputPath), 'utf8')),
    );
    const existing = this.sessions.get(sessionId);
    if (existing) {
      existing.reset(project, existing.revision, 'Open editable project');
      return existing;
    }
    return this.create(sessionId, project);
  }
}
