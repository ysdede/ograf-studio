import { createOGrafAuthoringHost } from './index';
import path from 'node:path';
import fs from 'node:fs/promises';
import { migrateProject } from '@ograf-editor/scene-model';

const port = Number(process.env.OGRAF_MCP_PORT ?? 4318);
const sourceRoot = await fs.realpath(path.resolve(import.meta.dirname, '../../..'));
const { httpServer, workspace } = createOGrafAuthoringHost({ sourceRoot });
// A trusted, explicit recovery snapshot is read only for this launch. It is not a native save.
if (process.env.OGRAF_RECOVERY_SNAPSHOT) {
  const snapshot = JSON.parse(await fs.readFile(process.env.OGRAF_RECOVERY_SNAPSHOT, 'utf8'));
  const project = migrateProject(snapshot.project);
  const session = workspace.setEditorProject(
    project,
    'Restore explicit migration recovery snapshot',
  );
  if (!session.snapshot().validation.valid)
    throw new Error('Recovery project failed native validation.');
}

httpServer.listen(port, '127.0.0.1', () => {
  console.log(`OGraf authoring MCP: http://127.0.0.1:${port}/mcp`);
  console.log(`Editor bridge: ws://127.0.0.1:${port}/editor`);
  console.log(`Workspace root: ${workspace.root}`);
});
