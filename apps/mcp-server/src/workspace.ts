import { lstatSync, realpathSync } from 'node:fs';
import { access, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const executeFile = promisify(execFile);
import { AuthoringSession } from '@ograf-editor/authoring-core';
import {
  createProject,
  isProjectSourcePath,
  migrateProject,
  type Project,
} from '@ograf-editor/scene-model';

/** One message for all three rejection sites; callers and tests match on its stable wording. */
function outsideRootError(root: string): Error {
  return new Error(`Path must remain inside the configured workspace root: ${root}`);
}

/** A relative path leaves its base only via a whole `..` segment, never a name like `..assets`. */
function escapesBase(rel: string): boolean {
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
}

export class AuthoringWorkspace {
  readonly root: string;
  readonly sessions = new Map<string, AuthoringSession>();
  readonly bootstrapDesignWorkspace?: (
    name: string,
  ) => ReturnType<AuthoringWorkspace['createDesignWorkspace']>;

  constructor(
    root = process.env.OGRAF_WORKSPACE_ROOT ?? fileURLToPath(new URL('../../../', import.meta.url)),
    private readonly toolkitSource = process.env.OGRAF_TOOLKIT_ROOT ??
      process.env.OGRAF_TOOLKIT_SOURCE,
  ) {
    this.root = resolve(root);
    if (toolkitSource) this.bootstrapDesignWorkspace = this.createDesignWorkspace.bind(this);
    this.sessions.set('editor', new AuthoringSession(createProject(), 'editor'));
  }

  /** Delegate optional project scaffolding to a separately installed OGraf toolkit. */
  private async createDesignWorkspace(name: string) {
    if (
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name) ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name)
    )
      throw new Error('Use a simple lowercase workspace name (letters, numbers, hyphens).');

    const sourceRoot = await realpath(fileURLToPath(new URL('../../../', import.meta.url)));
    const projectsRoot = await realpath(this.root);
    if (relative(sourceRoot, projectsRoot) === '') {
      throw new Error(
        'Design-workspace bootstrap requires a separate projects root. Set OGRAF_WORKSPACE_ROOT to your projects directory before starting MCP.',
      );
    }
    if (!this.toolkitSource) {
      throw new Error(
        'Design-workspace bootstrap requires OGRAF_TOOLKIT_ROOT pointing to the separate ograf-toolkit checkout.',
      );
    }
    const toolkitRoot = await realpath(this.toolkitSource);
    if (toolkitRoot === projectsRoot)
      throw new Error('Design-workspace bootstrap requires a separate projects root.');
    const launcher = join(toolkitRoot, 'tools/run-kit.mjs');
    await access(launcher);
    let stdout: string;
    try {
      ({ stdout } = await executeFile(process.execPath, [launcher, 'init-workspace', name], {
        cwd: toolkitRoot,
        env: {
          ...process.env,
          OGRAF_STUDIO_SOURCE: sourceRoot,
          OGRAF_TOOLKIT_ROOT: toolkitRoot,
          OGRAF_PROJECTS_ROOT: projectsRoot,
          OGRAF_WORKSPACE_ROOT: projectsRoot,
        },
        encoding: 'utf8',
        windowsHide: true,
        timeout: 60_000,
        maxBuffer: 1024 * 1024,
      }));
    } catch (error) {
      const detail = error as Error & { stderr?: string };
      throw new Error(`OGraf toolkit bootstrap failed: ${detail.stderr?.trim() || detail.message}`);
    }
    const created = JSON.parse(stdout) as {
      directory: string;
      designFile: string;
      [key: string]: unknown;
    };
    const expected = join(projectsRoot, 'design-workspaces', name);
    if (
      created.directory !== expected ||
      created.designFile !== join(expected, 'graphic.design.json')
    ) {
      throw new Error('OGraf toolkit returned an unexpected workspace location.');
    }
    return {
      ...created,
      status: 'UNREVIEWED_STARTER' as const,
      sourceRoot,
      projectsRoot,
      toolkitRoot,
    };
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
    if (escapesBase(rel)) throw outsideRootError(this.root);

    // The root itself may be reached through a link, so compare against its canonical path.
    let realRoot: string;
    try {
      realRoot = realpathSync(this.root);
    } catch {
      realRoot = this.root;
    }

    let cursor = this.root;
    for (const segment of rel.split(sep)) {
      const next = join(cursor, segment);
      // Only a genuinely absent path is treated as a new segment; other stat
      // failures (permissions, I/O) surface instead of silently allowing a path.
      const stats = lstatSync(next, { throwIfNoEntry: false });
      if (!stats) {
        // Remaining segments do not exist yet and are plain names, so the verified
        // prefix already bounds where the caller can read or write.
        return target;
      }
      if (!stats.isSymbolicLink()) {
        cursor = next;
        continue;
      }
      let real: string;
      try {
        real = realpathSync(next);
      } catch {
        // A dangling link cannot be proven contained; refuse it.
        throw outsideRootError(this.root);
      }
      const realRel = relative(realRoot, real);
      if (!escapesBase(realRel)) {
        cursor = real;
        continue;
      }
      throw outsideRootError(this.root);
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
      existing.reset(project, existing.revision, 'Open editable project', {
        documentContext: 'standalone',
      });
      return existing;
    }
    return this.create(sessionId, project);
  }
}
