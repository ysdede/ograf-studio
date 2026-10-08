import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { connection, call, repo, sourceIdentity } from './kit';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  if (i < 0 || !args[i + 1]) throw new Error('Missing ' + name);
  return args[i + 1]!;
};
if (
  process.env.OGRAF_PROBE_LAUNCHER_OWNED !== 'true' ||
  Number(process.env.OGRAF_PROBE_LAUNCHER_PID) !== process.ppid
)
  throw new Error('Owned launcher required');
const endpoint = option('--mcp');
if (endpoint !== 'http://127.0.0.1:4319/mcp') throw new Error('Dedicated owned MCP port required');
const original = path.resolve(option('--design'));
assert.equal(
  await fs.realpath(original),
  await fs.realpath(
    path.join(repo, 'design-workspaces/independent-creative-trial-20261001/graphic.design.json'),
  ),
);
const bytes = await fs.readFile(original);
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const identity = await sourceIdentity();
const pack = JSON.parse(bytes.toString('utf8'));
const originalTarget = pack.target;
pack.target = { studioVersion: identity.studioVersion, sourceDigest: identity.sourceDigest };
pack.stage = 'production';
const out = path.join(repo, 'design-kit/reports/submission-cleanup-live-' + randomUUID());
await fs.mkdir(out);
const input = path.join(out, 'rejected-production-boundary.design.json');
await fs.writeFile(input, JSON.stringify(pack, null, 2) + '\n', { flag: 'wx' });
const conn = await connection(endpoint);
try {
  const before = await call(conn.client, 'list_sessions');
  const editorBefore = await call(conn.client, 'get_project', { sessionId: 'editor' });
  let stdout = '',
    stderr = '',
    exitCode = 0;
  try {
    const result = await promisify(execFile)(
      process.execPath,
      ['--import', 'tsx', 'scripts/design-kit/cli.ts', 'apply', input, '--url', endpoint],
      { cwd: repo, windowsHide: true, timeout: 60000, maxBuffer: 2 * 1024 * 1024 },
    );
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    const e = error as Error & { code?: number | string; stdout?: string; stderr?: string };
    exitCode = Number(e.code);
    stdout = e.stdout ?? '';
    stderr = e.stderr ?? '';
  }
  assert.equal(exitCode, 1, 'CLI must reject production apply');
  const summary = JSON.parse(stdout.trim());
  const reportPath = await fs.realpath(summary.reportPath);
  assert.equal(path.dirname(reportPath), await fs.realpath(path.join(repo, 'design-kit/reports')));
  const reportBytes = await fs.readFile(reportPath);
  const rejected = JSON.parse(reportBytes.toString('utf8'));
  assert.equal(rejected.applicationGate.status, 'rejected');
  assert.equal(rejected.applicationGate.sessionCleanup.status, 'deleted');
  assert.equal(rejected.applicationGate.sessionCleanup.sessionId, rejected.sessionId);
  assert(
    rejected.textBoundaryCoverage.issues.some((x: string) => x.includes('live-status')),
    'Actual missing status boundary required',
  );
  const after = await call(conn.client, 'list_sessions');
  const editorAfter = await call(conn.client, 'get_project', { sessionId: 'editor' });
  assert.deepEqual(after, before, 'Rejected apply must leave no session/revision change');
  assert.equal(
    sha(JSON.stringify(editorAfter)),
    sha(JSON.stringify(editorBefore)),
    'Editor untouched',
  );
  assert.equal(sha(await fs.readFile(original)), sha(bytes), 'Original input untouched');
  await fs.writeFile(
    path.join(out, 'report.json'),
    JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        status: 'PASS',
        scope:
          'Actual CLI apply via owned HTTP MCP; production boundary rejection deletes only its freshly built named session. No renderer/certification or visual claim.',
        source: identity,
        input: {
          original,
          originalSha256: sha(bytes),
          originalTarget,
          reviewedInMemoryTarget: pack.target,
          originalUnchanged: true,
        },
        cli: { exitCode, stdout, stderr },
        rejectedReport: { path: reportPath, sha256: sha(reportBytes) },
        applicationGate: rejected.applicationGate,
        sessionsBefore: before,
        sessionsAfter: after,
        editorBeforeSha256: sha(JSON.stringify(editorBefore)),
        editorAfterSha256: sha(JSON.stringify(editorAfter)),
        editorUnchanged: true,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  );
  console.log(
    JSON.stringify({
      status: 'PASS',
      report: path.join(out, 'report.json'),
      freshSessionDeleted: rejected.sessionId,
      editorUnchanged: true,
    }),
  );
} finally {
  await conn.close();
}
