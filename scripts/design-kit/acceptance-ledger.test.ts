import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { createProject } from '@ograf-editor/scene-model';
import { buildExportArtifactsWithRuntime, getExportProfile } from '@ograf-editor/codegen';
import { validateManifest, validateProject } from '@ograf-editor/validation';
import {
  GATE_KEYS,
  acceptanceLedgerSchema,
  checkAcceptanceLedger,
  readAcceptanceLedger,
  sha256,
} from './acceptance-ledger';

const SOURCE_DIGEST = 'a'.repeat(64);
const STUDIO_VERSION = '0.22.0';
type Profile = 'realtime' | 'non-realtime' | 'dual';

interface FixtureEvidence {
  path: string;
  sha256: string;
  kind: string;
}
interface FixtureGate {
  status: string;
  reason?: string;
  evidence: FixtureEvidence[];
}
interface FixtureArtifact {
  path: string;
  sha256: string;
  kind: string;
  role: string;
  profile: string;
  sourceDigest: string;
}
interface FixtureLedger {
  schemaVersion: number;
  designPackage: { path: string; sha256: string; sourceDigest: string; studioVersion: string };
  references: { id: string; path: string; sha256: string; kind: string }[];
  authorityDecisions: {
    feature: string;
    sourceIds: string[];
    selectedSourceId?: string;
    authoredChoice?: string;
    rationale: string;
    differences: string[];
  }[];
  deliveryPolicy: {
    requiredWholeOutputTransparencyPhases: string[];
    requiredMotionCases: string[];
  };
  artifacts: FixtureArtifact[];
  gates: Record<string, FixtureGate>;
}
interface FixtureReport {
  design: { sha256: string; target: { sourceDigest: string; studioVersion: string } };
  gates: Record<string, string>;
  native: { checks: { pass: boolean }[]; dataCases: { pass: boolean }[] };
  artifacts: { path: string; sha256: string; kind: string }[];
  certification: { certification: { valid: boolean } };
  delivery: {
    designSourceDigest: string;
    studioVersion: string;
    profile: string;
    masterSha256: string;
    exportSha256: string;
    masterHashMatchesReceipt: boolean;
    exportHashMatchesReceipt: boolean;
    identityConsistent: boolean;
  };
  runtimeEvidence: {
    status: string;
    failed: string[];
    notTested: string[];
    reviewRequired: string[];
    cases: { name: string; applicable: boolean; status: string }[];
  };
  runtimeRoundTrip: {
    transparencyAcceptance: {
      status: string;
      checks: { phase: string; status: string }[];
      scope: string;
    };
  };
}
interface FixtureApproval {
  kind: string;
  reviewer: string;
  verdict: string;
  referenceAuthority: string;
  scopes: string[];
  designSourceDigest: string;
  masterSha256: string;
  exportSha256: string;
}

/** Genuine canonical artifacts: a real native project and a real .ograf.zip built by the export compiler. */
async function buildNativeArtifacts(profile: Profile, projectId?: string) {
  const base = createProject({ name: 'Acceptance Fixture', version: STUDIO_VERSION });
  const project = projectId ? { ...base, id: projectId } : base;
  const composition = project.compositions[0]!;
  const artifacts = buildExportArtifactsWithRuntime(
    project,
    composition,
    '',
    getExportProfile(profile),
  );
  expect(artifacts.valid).toBe(true);
  expect(validateProject(project).valid).toBe(true);
  expect(validateManifest(artifacts.manifest).valid).toBe(true);
  const masterBytes = Buffer.from(JSON.stringify(project, null, 2) + '\n');
  const zip = new JSZip();
  zip.file(artifacts.manifestFileName, JSON.stringify(artifacts.manifest, null, 2));
  zip.file('main.js', artifacts.mainJs);
  for (const resource of artifacts.resources)
    zip.file(resource.path, resource.data, { base64: resource.base64 });
  const exportBytes = Buffer.from(
    await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
  );
  return { masterBytes, exportBytes, projectId: project.id };
}

async function fixture(
  options: { profile?: Profile; requiredAlpha?: ('start' | 'end')[]; runtimeCases?: string[] } = {},
) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-ledger-'));
  const profile = options.profile ?? 'realtime';
  const motion = options.runtimeCases ?? [];
  const design = Buffer.from(
    JSON.stringify(
      {
        target: { sourceDigest: SOURCE_DIGEST, studioVersion: STUDIO_VERSION },
        delivery: { profile },
        ...(motion.length
          ? { runtimeCases: { version: 1, updates: motion.map((name) => ({ name })) } }
          : {}),
      },
      null,
      2,
    ) + '\n',
  );
  await fs.writeFile(path.join(root, 'design.json'), design);
  await fs.writeFile(path.join(root, 'reference.md'), 'written geometry reference');
  const { masterBytes, exportBytes } = await buildNativeArtifacts(profile);
  await fs.writeFile(path.join(root, 'master.ogs'), masterBytes);
  await fs.writeFile(path.join(root, 'playout.ograf.zip'), exportBytes);

  const report: FixtureReport = {
    design: {
      sha256: sha256(design),
      target: { sourceDigest: SOURCE_DIGEST, studioVersion: STUDIO_VERSION },
    },
    gates: {
      numeric: 'pass',
      data: 'pass',
      browser: 'capture-observed-review-required',
      runtime: 'methods-executed-roundtrip-review-required',
      certification: 'project-certified',
    },
    native: { checks: [], dataCases: [] },
    artifacts: [],
    certification: { certification: { valid: true } },
    delivery: {
      designSourceDigest: SOURCE_DIGEST,
      studioVersion: STUDIO_VERSION,
      profile,
      masterSha256: sha256(masterBytes),
      exportSha256: sha256(exportBytes),
      masterHashMatchesReceipt: true,
      exportHashMatchesReceipt: true,
      identityConsistent: true,
    },
    runtimeEvidence: {
      status: 'review-required',
      failed: [],
      notTested: [],
      reviewRequired: [],
      cases: [],
    },
    runtimeRoundTrip: {
      transparencyAcceptance: {
        status: 'pass',
        checks: [],
        scope: 'whole-output Start/End decoded alpha',
      },
    },
  };
  const approval: FixtureApproval = {
    kind: 'visual-approval',
    reviewer: 'Design QA reviewer',
    verdict: 'approved',
    referenceAuthority: 'written',
    scopes: ['visual', 'browserFonts', 'runtime'],
    designSourceDigest: SOURCE_DIGEST,
    masterSha256: sha256(masterBytes),
    exportSha256: sha256(exportBytes),
  };
  const gates: Record<string, FixtureGate> = {};
  for (const key of GATE_KEYS)
    gates[key] = {
      status: 'pass',
      evidence: [
        key === 'visual'
          ? { path: 'visual-approval.json', sha256: '', kind: 'visual-approval' }
          : { path: 'report.json', sha256: '', kind: 'native-probe-report' },
      ],
    };
  const ledger: FixtureLedger = {
    schemaVersion: 1,
    designPackage: {
      path: 'design.json',
      sha256: sha256(design),
      sourceDigest: SOURCE_DIGEST,
      studioVersion: STUDIO_VERSION,
    },
    references: [
      {
        id: 'written',
        path: 'reference.md',
        sha256: sha256(Buffer.from('written geometry reference')),
        kind: 'reference',
      },
    ],
    authorityDecisions: [
      {
        feature: 'layout',
        sourceIds: ['written'],
        selectedSourceId: 'written',
        rationale: 'Written geometry is authoritative.',
        differences: [],
      },
    ],
    deliveryPolicy: {
      requiredWholeOutputTransparencyPhases: options.requiredAlpha ?? [],
      requiredMotionCases: [],
    },
    artifacts: [
      {
        path: 'master.ogs',
        sha256: sha256(masterBytes),
        kind: 'project JSON',
        role: 'editable-master',
        profile,
        sourceDigest: SOURCE_DIGEST,
      },
      {
        path: 'playout.ograf.zip',
        sha256: sha256(exportBytes),
        kind: 'EBU graphics package',
        role: 'playout-export',
        profile,
        sourceDigest: SOURCE_DIGEST,
      },
    ],
    gates,
  };

  // Bind the structured report and human approval to the genuine artifacts.
  report.artifacts = [
    { path: 'master.ogs', sha256: ledger.artifacts[0]!.sha256, kind: 'editable-master' },
    {
      path: 'playout.ograf.zip',
      sha256: ledger.artifacts[1]!.sha256,
      kind: 'Studio-exported-package',
    },
  ];
  report.runtimeEvidence.cases = motion.map((name) => ({
    name,
    applicable: true,
    status: 'review-required',
  }));
  if (options.requiredAlpha?.length)
    report.runtimeRoundTrip.transparencyAcceptance.checks = options.requiredAlpha.map((phase) => ({
      phase,
      status: 'pass',
    }));

  const writeJson = async (name: string, value: unknown) => {
    const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n');
    await fs.writeFile(path.join(root, name), bytes);
    return sha256(bytes);
  };
  /** Re-derive every on-disk-bound hash (design, artifacts, referenced evidence) without touching report internals. */
  const sync = async () => {
    ledger.designPackage.sha256 = sha256(await fs.readFile(path.join(root, 'design.json')));
    ledger.references[0]!.sha256 = sha256(await fs.readFile(path.join(root, 'reference.md')));
    for (const artifact of ledger.artifacts)
      artifact.sha256 = sha256(await fs.readFile(path.join(root, artifact.path)));
    const reportSha = await writeJson('report.json', report);
    const approvalSha = await writeJson('visual-approval.json', approval);
    for (const key of GATE_KEYS)
      for (const item of ledger.gates[key]!.evidence) {
        if (item.path === 'report.json') item.sha256 = reportSha;
        else if (item.path === 'visual-approval.json') item.sha256 = approvalSha;
      }
  };
  await sync();
  const optionsFor = () => ({
    repoRoot: root,
    sourceDigest: SOURCE_DIGEST,
    studioVersion: STUDIO_VERSION,
    ledger,
  });
  return { root, ledger, report, approval, optionsFor, sync };
}

async function cleanup(root: string) {
  await fs.rm(root, { recursive: true, force: true });
}

describe('acceptance ledger final closure', () => {
  it('accepts a genuine canonical master, export and structured gate reports', async () => {
    const f = await fixture({ requiredAlpha: ['start'], runtimeCases: ['realtime'] });
    try {
      const result = await checkAcceptanceLedger({ ...f.optionsFor(), requireAccepted: true });
      expect(result.status).toBe('DECLARED_ACCEPTANCE_INTEGRITY_VERIFIED');
    } finally {
      await cleanup(f.root);
    }
  });

  it('preserves pending draft integrity without claiming acceptance', async () => {
    const f = await fixture();
    try {
      f.ledger.gates.numericModel = { status: 'pending', evidence: [] };
      expect((await checkAcceptanceLedger(f.optionsFor())).status).toBe(
        'EVIDENCE_INTEGRITY_VERIFIED',
      );
      await expect(
        checkAcceptanceLedger({ ...f.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('pending');
    } finally {
      await cleanup(f.root);
    }
  });

  it('rejects the same generic prose review for machine gates', async () => {
    const f = await fixture();
    try {
      await fs.writeFile(path.join(f.root, 'review.md'), 'looks good to me');
      const reviewSha = sha256(Buffer.from('looks good to me'));
      for (const key of ['numericModel', 'dataSchema', 'runtime', 'certificationArtifacts'])
        f.ledger.gates[key]!.evidence = [{ path: 'review.md', sha256: reviewSha, kind: 'review' }];
      await expect(
        checkAcceptanceLedger({ ...f.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('native-probe-report');
    } finally {
      await cleanup(f.root);
    }
  });

  it('rejects a fake export archive and a fake master document', async () => {
    const fakeZip = await fixture();
    try {
      await fs.writeFile(path.join(fakeZip.root, 'playout.ograf.zip'), 'not an archive');
      await fakeZip.sync();
      await expect(
        checkAcceptanceLedger({ ...fakeZip.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow(/ZIP archive|ograf\.json manifest/);
    } finally {
      await cleanup(fakeZip.root);
    }
    const fakeMaster = await fixture();
    try {
      await fs.writeFile(
        path.join(fakeMaster.root, 'master.ogs'),
        JSON.stringify({ id: 'not-a-project' }),
      );
      await fakeMaster.sync();
      await expect(
        checkAcceptanceLedger({ ...fakeMaster.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('native project validation');
    } finally {
      await cleanup(fakeMaster.root);
    }
  });

  it('rejects a master and export whose scene identity differs', async () => {
    const f = await fixture();
    try {
      const { masterBytes } = await buildNativeArtifacts('realtime', 'project-other-identity');
      await fs.writeFile(path.join(f.root, 'master.ogs'), masterBytes);
      await f.sync();
      await expect(
        checkAcceptanceLedger({ ...f.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('scene identity');
    } finally {
      await cleanup(f.root);
    }
  });

  it('rejects reported inner runtime failures and untested applicable gates', async () => {
    const failed = await fixture();
    try {
      failed.report.runtimeEvidence.failed = ['realtime'];
      failed.report.runtimeEvidence.status = 'fail';
      await failed.sync();
      await expect(
        checkAcceptanceLedger({ ...failed.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('inner');
    } finally {
      await cleanup(failed.root);
    }
    const untested = await fixture({ runtimeCases: ['realtime'] });
    try {
      untested.report.runtimeEvidence.notTested = ['declaredRuntimeCases'];
      await untested.sync();
      await expect(
        checkAcceptanceLedger({ ...untested.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('untested');
    } finally {
      await cleanup(untested.root);
    }
  });

  it('rejects an unclosed required whole-output transparency phase', async () => {
    const f = await fixture({ requiredAlpha: ['start'] });
    try {
      f.report.runtimeRoundTrip.transparencyAcceptance = {
        status: 'fail',
        checks: [{ phase: 'start', status: 'fail' }],
        scope: 'x',
      };
      await f.sync();
      await expect(
        checkAcceptanceLedger({ ...f.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('transparency');
    } finally {
      await cleanup(f.root);
    }
  });

  it('rejects a visual approval missing human scope or delivery identity', async () => {
    const noScope = await fixture();
    try {
      noScope.approval.scopes = ['visual'];
      await noScope.sync();
      await expect(
        checkAcceptanceLedger({ ...noScope.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('scope');
    } finally {
      await cleanup(noScope.root);
    }
    const staleIdentity = await fixture();
    try {
      staleIdentity.approval.exportSha256 = 'b'.repeat(64);
      await staleIdentity.sync();
      await expect(
        checkAcceptanceLedger({ ...staleIdentity.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('delivery identities');
    } finally {
      await cleanup(staleIdentity.root);
    }
  });

  it('rejects stale evidence after the design is rehashed or the export is rebuilt', async () => {
    const rehashed = await fixture();
    try {
      await fs.writeFile(
        path.join(rehashed.root, 'design.json'),
        JSON.stringify({
          target: { sourceDigest: SOURCE_DIGEST, studioVersion: STUDIO_VERSION },
          delivery: { profile: 'realtime' },
          note: 'edited',
        }),
      );
      await rehashed.sync();
      await expect(
        checkAcceptanceLedger({ ...rehashed.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('stale');
    } finally {
      await cleanup(rehashed.root);
    }
    const rebuilt = await fixture();
    try {
      const { exportBytes } = await buildNativeArtifacts('realtime', 'project-rebuilt-export');
      await fs.writeFile(path.join(rebuilt.root, 'playout.ograf.zip'), exportBytes);
      await rebuilt.sync();
      await expect(
        checkAcceptanceLedger({ ...rebuilt.optionsFor(), requireAccepted: true }),
      ).rejects.toThrow('identity');
    } finally {
      await cleanup(rebuilt.root);
    }
  });

  it('confines ledger and evidence files through real paths', async () => {
    const f = await fixture();
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-ledger-outside-'));
    try {
      await fs.writeFile(path.join(outside, 'foreign.json'), '{}');
      await fs.symlink(
        outside,
        path.join(f.root, 'linked'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );
      await expect(readAcceptanceLedger(f.root, 'linked/foreign.json')).rejects.toThrow('inside');
      f.ledger.references[0]!.path = 'linked/foreign.json';
      await expect(checkAcceptanceLedger(f.optionsFor())).rejects.toThrow('escapes');
      f.ledger.references[0]!.path = 'reference.md';
      await fs.writeFile(path.join(f.root, 'reference.md'), 'modified');
      await expect(checkAcceptanceLedger(f.optionsFor())).rejects.toThrow('SHA256');
    } finally {
      await cleanup(f.root);
      await cleanup(outside);
    }
  });

  it('requires every gate and resolved authority in the envelope', async () => {
    const f = await fixture();
    try {
      const missing = structuredClone(f.ledger);
      delete missing.gates.visual;
      expect(acceptanceLedgerSchema.safeParse(missing).success).toBe(false);
      f.ledger.authorityDecisions[0]!.selectedSourceId = 'unknown';
      expect(acceptanceLedgerSchema.safeParse(f.ledger).success).toBe(false);
    } finally {
      await cleanup(f.root);
    }
  });
});
