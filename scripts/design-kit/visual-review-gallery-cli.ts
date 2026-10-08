import path from 'node:path';
import { createVisualReviewGallery } from './visual-review-gallery';
import { getProjectsRoot } from './project-root';

function usage(): never {
  throw new Error(
    'Usage: node --import tsx scripts/design-kit/visual-review-gallery-cli.ts <absolute-report-path> --sha256 <expected-report-sha256> [--output-directory <absolute-new-directory>]',
  );
}

async function main(argv: string[]) {
  if (argv.length < 3) usage();
  const reportPath = argv[0]!;
  if (!path.isAbsolute(reportPath)) throw new Error('The runtime report path must be absolute.');
  const shaIndex = argv.indexOf('--sha256');
  if (shaIndex < 1 || !argv[shaIndex + 1]) usage();
  const outputIndex = argv.indexOf('--output-directory');
  if (outputIndex >= 0 && (!argv[outputIndex + 1] || !path.isAbsolute(argv[outputIndex + 1]!)))
    throw new Error(
      '--output-directory must be an absolute new path inside the same workspace evidence directory.',
    );
  if (argv.length !== (outputIndex >= 0 ? 5 : 3)) usage();
  if (outputIndex >= 0 && (outputIndex !== 3 || argv[1] !== '--sha256')) usage();
  const sourceRepo = path.resolve(import.meta.dirname, '../..');
  const projectRoot = await getProjectsRoot(sourceRepo);
  const result = await createVisualReviewGallery({
    repoRoot: projectRoot,
    reportPath,
    expectedReportSha256: argv[shaIndex + 1]!,
    ...(outputIndex >= 0 ? { outputDirectory: argv[outputIndex + 1]! } : {}),
  });
  process.stdout.write(
    `${JSON.stringify({ htmlPath: result.htmlPath, manifestPath: result.manifestPath, verifiedPngArtifactCount: result.manifest.verifiedPngArtifactCount, selectedPhaseCount: result.manifest.selectedPhaseCount }, null, 2)}\n`,
  );
}

main(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
