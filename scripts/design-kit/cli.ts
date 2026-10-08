import fs from 'node:fs/promises';
import path from 'node:path';
import { createDesignWorkspace, writeDraftMigration, writeExecutionReport } from './workspace';
import { parseDesignPackage } from './schema';
import {
  checkAcceptanceLedger,
  pendingAcceptanceLedger,
  readAcceptanceLedger,
} from './acceptance-ledger';
import { migrateV1Draft, assertLiveSubmission } from './coverage';
import { deleteRejectedBuiltSession } from './submission-cleanup';
import {
  buildPackage,
  call,
  connection,
  generateContract,
  inspectPackage,
  kitDirectory,
  repo,
  sourceIdentity,
} from './kit';
import {
  DEFAULT_MCP_ENDPOINT,
  meetsReadinessThreshold,
  type ReadinessThreshold,
  verifiedConnection,
} from './live-connection';
import { getProjectsRoot, resolveProjectFile } from './project-root';

const [command, file, ...options] = process.argv.slice(2);
function parseDiagnosticOptions(args: string[]): Map<string, string> {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index++) {
    const name = args[index]!;
    if (name !== '--url' && name !== '--require')
      throw new Error(`Unknown diagnose option: ${name}`);
    if (flags.has(name)) throw new Error(`Option ${name} may only be specified once.`);
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`${name} requires a value.`);
    flags.set(name, value);
    index++;
  }
  return flags;
}

function parseReadinessThreshold(value: string | undefined): ReadinessThreshold {
  if (value === undefined || value === 'transport') return 'transport';
  if (value === 'editor' || value === 'certification') return value;
  throw new Error('--require must be transport, editor, or certification.');
}

async function main() {
  const projectsRoot = await getProjectsRoot(repo);
  if (
    command === 'init-ledger' ||
    command === 'check-acceptance' ||
    command === 'check-evidence' ||
    command === 'migrate-v2'
  ) {
    if (!file)
      throw new Error(
        `Usage: ${command} <design.json>${command === 'migrate-v2' ? ' <new-output>' : ''}`,
      );
    const input = await resolveProjectFile(projectsRoot, file);
    const bytes = await fs.readFile(input);
    const pack = parseDesignPackage(JSON.parse(bytes.toString('utf8')));
    if (command === 'migrate-v2') {
      if (pack.formatVersion !== 2 || options.length !== 1)
        throw new Error('migrate-v2 expects v2 input and one new output.');
      const output = path.resolve(projectsRoot, options[0]!);
      const ledgerPath = path
        .relative(projectsRoot, output + '.acceptance-ledger.json')
        .replaceAll('\\', '/');
      const realRoot = await fs.realpath(projectsRoot);
      for (const parent of [
        path.dirname(output),
        path.dirname(path.resolve(projectsRoot, ledgerPath)),
      ]) {
        const relative = path.relative(realRoot, await fs.realpath(parent));
        if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
          throw new Error('Migration output escapes repository.');
      }
      for (const candidate of [output, path.resolve(projectsRoot, ledgerPath)]) {
        try {
          await fs.lstat(candidate);
        } catch (error: any) {
          if (error.code === 'ENOENT') continue;
          throw error;
        }
        throw new Error(`Migration refuses existing output: ${candidate}`);
      }
      const draft = {
        ...pack,
        formatVersion: 3,
        stage: 'starter',
        evidenceLedger: { schemaVersion: 1, path: ledgerPath },
      };
      parseDesignPackage(draft);
      const draftBytes = Buffer.from(JSON.stringify(draft, null, 2) + '\n');
      await writeDraftMigration({
        repoRoot: repo,
        projectRoot: projectsRoot,
        outputPath: ledgerPath,
        draft: pendingAcceptanceLedger(
          path.relative(projectsRoot, output).replaceAll('\\', '/'),
          draftBytes,
          pack.target,
        ),
      });
      try {
        await writeDraftMigration({
          repoRoot: repo,
          projectRoot: projectsRoot,
          outputPath: options[0]!,
          draft,
        });
      } catch (error) {
        await fs.unlink(path.resolve(projectsRoot, ledgerPath));
        throw error;
      }
      console.log(
        'Wrote unapproved v3 draft and pending ledger; native operations and source target retained.',
      );
      return;
    }
    if (options.length || !pack.evidenceLedger)
      throw new Error('Declare evidenceLedger first; this command accepts no options.');
    if (command === 'init-ledger') {
      await writeDraftMigration({
        repoRoot: repo,
        projectRoot: projectsRoot,
        outputPath: pack.evidenceLedger.path,
        draft: pendingAcceptanceLedger(
          path.relative(projectsRoot, input).replaceAll('\\', '/'),
          bytes,
          pack.target,
        ),
      });
      console.log('Created pending ledger without overwriting evidence; no approval inherited.');
      return;
    }
    const identity = await sourceIdentity();
    const ledger = await readAcceptanceLedger(projectsRoot, pack.evidenceLedger.path);
    console.log(
      JSON.stringify(
        await checkAcceptanceLedger({
          repoRoot: projectsRoot,
          ledger,
          sourceDigest: identity.sourceDigest,
          studioVersion: identity.studioVersion,
          inputPath: input,
          requireAccepted: command === 'check-acceptance',
        }),
        null,
        2,
      ),
    );
    return;
  }

  if (command === 'migrate-v1') {
    if (!file || options.length !== 1) throw new Error('Usage: migrate-v1 <input> <new-output>');
    const raw = JSON.parse(await fs.readFile(await resolveProjectFile(projectsRoot, file), 'utf8'));
    const draft = migrateV1Draft(raw);
    parseDesignPackage(draft);
    await writeDraftMigration({
      repoRoot: repo,
      projectRoot: projectsRoot,
      outputPath: options[0]!,
      draft,
    });
    console.log(
      'Wrote an unapproved v2 starter; target retained, explicit source/domain/profile review required.',
    );
    return;
  }
  if (command === 'check-compiled-fields') {
    if (file || options.length) throw new Error('Usage: check-compiled-fields');
    const { loadCompiledFieldCoverage } = await import('./compiled-field-coverage');
    const baseline = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'compiled-field-baseline.json'), 'utf8'),
    );
    const decisions = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'compiled-field-decisions.json'), 'utf8'),
    );
    const { report } = loadCompiledFieldCoverage(repo, baseline, decisions);
    console.log(
      JSON.stringify(
        {
          status: report.errors.length ? 'REVIEW_REQUIRED' : 'SOURCE_REVIEWED',
          ...report,
          scope:
            'Descriptor source/guide/test reference review; no execution or production acceptance is inferred.',
        },
        null,
        2,
      ),
    );
    if (report.errors.length) process.exitCode = 1;
    return;
  }
  if (command === 'snapshot') {
    console.log(JSON.stringify(await generateContract(), null, 2));
    return;
  }
  if (command === 'check-lock' || command === 'init-workspace') {
    const current = await sourceIdentity();
    const lock = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'generated/source-lock.json'), 'utf8'),
    );
    if (current.sourceDigest !== lock.sourceDigest || current.studioVersion !== lock.studioVersion)
      throw new Error(
        'Design-kit source lock is stale. Review changes before regenerating the snapshot.',
      );
    if (command === 'check-lock') {
      console.log('Source lock matches current implementation.');
      return;
    }
    if (!file || options.length) throw new Error('Usage: init-workspace <lowercase-name>');
    const template = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'templates/graphic.template.json'), 'utf8'),
    );
    console.log(
      JSON.stringify(
        await createDesignWorkspace({
          repoRoot: repo,
          projectRoot: projectsRoot,
          name: file,
          template,
          source: current,
        }),
        null,
        2,
      ),
    );
    return;
  }
  if (command === 'diagnose') {
    const flags = parseDiagnosticOptions([...(file ? [file] : []), ...options]);
    const endpoint = flags.get('--url') ?? DEFAULT_MCP_ENDPOINT;
    const required = parseReadinessThreshold(flags.get('--require'));
    const conn = await verifiedConnection(endpoint);
    try {
      console.log(JSON.stringify({ ...conn.readiness, required }, null, 2));
      if (!meetsReadinessThreshold(conn.readiness, required)) process.exitCode = 1;
    } finally {
      await conn.close();
    }
    return;
  }
  if ((command !== 'validate' && command !== 'apply') || !file) {
    console.log(
      'Usage: tsx scripts/design-kit/cli.ts snapshot | init-ledger <design.json> | check-evidence <design.json> | check-acceptance <design.json> | migrate-v2 <input> <new-output> | check-lock | check-compiled-fields | init-workspace <name> | migrate-v1 <input> <new-output> | diagnose [--url http://127.0.0.1:4318/mcp] [--require transport|editor|certification] | validate <design.json> | apply <design.json> [--url http://127.0.0.1:4318/mcp]',
    );
    return;
  }
  const designFile = await resolveProjectFile(projectsRoot, file);
  const pack = parseDesignPackage(JSON.parse(await fs.readFile(designFile, 'utf8')));
  if (command === 'apply') {
    if (pack.stage === 'production' && pack.formatVersion !== 3)
      throw new Error(
        'Production submission requires deliberate migrate-v2 and a v3 evidence ledger.',
      );
    assertLiveSubmission(pack);
    if (pack.stage === 'production') {
      const identity = await sourceIdentity();
      await checkAcceptanceLedger({
        repoRoot: projectsRoot,
        ledger: await readAcceptanceLedger(projectsRoot, pack.evidenceLedger!.path),
        sourceDigest: identity.sourceDigest,
        studioVersion: identity.studioVersion,
        inputPath: designFile,
      });
    }
  }
  const urlIndex = options.indexOf('--url');
  if (urlIndex >= 0 && !options[urlIndex + 1])
    throw new Error('--url requires an explicit local MCP URL.');
  if (options.length && (options.length !== 2 || urlIndex !== 0))
    throw new Error('Unknown command option.');
  const endpoint = urlIndex >= 0 ? options[urlIndex + 1]! : DEFAULT_MCP_ENDPOINT;
  const conn = command === 'apply' ? await verifiedConnection(endpoint) : await connection();
  const readiness = 'readiness' in conn ? conn.readiness : undefined;
  let sessionId: string | undefined;
  try {
    const built = await buildPackage(conn.client, pack);
    sessionId = built.sessionId;
    let report = await inspectPackage(conn.client, pack, built);
    let reportPath: string;
    if (command === 'apply') {
      try {
        assertLiveSubmission(pack, report.textBoundaryCoverage.productionIssues);
      } catch (gateError) {
        const rejection = gateError instanceof Error ? gateError.message : String(gateError);
        const sessionCleanup = await deleteRejectedBuiltSession(built.sessionId, (ownedSessionId) =>
          call(conn.client, 'delete_session', { sessionId: ownedSessionId, confirm: true }),
        );
        const rejectedReport = {
          ...report,
          applicationGate: {
            status: 'rejected',
            rejection,
            sessionCleanup,
            scope:
              'Cleanup targets only the fresh named session returned by this CLI build invocation.',
          },
        };
        try {
          reportPath = await writeExecutionReport({
            repoRoot: repo,
            projectRoot: projectsRoot,
            inputPath: designFile,
            command,
            report: rejectedReport,
          });
        } catch (writeError) {
          const writeFailure =
            writeError instanceof Error ? writeError.message : String(writeError);
          const cleanupStatus =
            sessionCleanup.status === 'deleted'
              ? `fresh session ${built.sessionId} deleted`
              : `fresh session ${built.sessionId} cleanup failed: ${sessionCleanup.error}`;
          throw new Error(
            `${rejection}; ${cleanupStatus}; rejected report write failed: ${writeFailure}`,
          );
        }
        const cleanupStatus =
          sessionCleanup.status === 'deleted'
            ? `fresh session ${built.sessionId} deleted`
            : `fresh session ${built.sessionId} cleanup failed: ${sessionCleanup.error}`;
        console.log(
          JSON.stringify(
            {
              status: rejectedReport.status,
              stage: rejectedReport.contract.stage,
              submissionIssues: rejectedReport.contract.submissionIssues,
              applicationGate: rejectedReport.applicationGate,
              reportPath,
              ...(readiness ? { readiness } : {}),
            },
            null,
            2,
          ),
        );
        throw new Error(`${rejection}; ${cleanupStatus}; report: ${reportPath}`);
      }
    }
    reportPath = await writeExecutionReport({
      repoRoot: repo,
      projectRoot: projectsRoot,
      inputPath: designFile,
      command,
      report,
    });
    console.log(
      JSON.stringify(
        {
          status: report.status,
          stage: report.contract.stage,
          submissionIssues: report.contract.submissionIssues,
          sessionId: command === 'apply' ? built.sessionId : 'isolated-memory-only',
          measurements: report.checks.length,
          failed: report.checks.filter((x) => !x.pass).length,
          dataCases: report.dataCases.length,
          reportPath,
          ...(readiness ? { readiness } : {}),
        },
        null,
        2,
      ),
    );
    if (report.status === 'FAIL') process.exitCode = 1;
  } finally {
    if (command === 'validate' && sessionId)
      await call(conn.client, 'delete_session', { sessionId, confirm: true });
    await conn.close();
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
