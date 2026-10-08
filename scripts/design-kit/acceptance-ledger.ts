import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import JSZip from 'jszip';
import type { Project } from '@ograf-editor/scene-model';
import type { OGrafManifest } from '@ograf-editor/ograf-types';
import { getExportProfile, type ExportProfileMode } from '@ograf-editor/codegen';
import { validateManifest, validateProject } from '@ograf-editor/validation';

export const GATE_KEYS = [
  'numericModel',
  'dataSchema',
  'browserFonts',
  'runtime',
  'visual',
  'certificationArtifacts',
] as const;
export type GateKey = (typeof GATE_KEYS)[number];

/** Evidence kinds that close a gate: structured machine reports plus an explicit human visual record. */
const NATIVE_REPORT_KIND = 'native-probe-report';
const VISUAL_APPROVAL_KIND = 'visual-approval';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const text = z.string().trim().min(1);
const evidence = z
  .object({
    path: text,
    sha256: hash,
    kind: text,
    frame: z.number().int().nonnegative().optional(),
    payloadCase: text.optional(),
    renderer: text.optional(),
  })
  .strict();
const gate = z
  .object({
    status: z.enum(['pending', 'pass', 'fail', 'blocked', 'not-applicable']),
    reason: text.optional(),
    evidence: z.array(evidence),
  })
  .strict();

/** Explicit final-closure policy. Whole-output transparency phases are Start/End of the composed output, never per-asset alpha. */
export const deliveryPolicySchema = z
  .object({
    requiredWholeOutputTransparencyPhases: z.array(z.enum(['start', 'end'])),
    requiredMotionCases: z.array(text),
  })
  .strict();

/** A named human decision: reviewer, verdict, reference authority, reviewed scopes and exact delivery identities. */
export const visualApprovalSchema = z
  .object({
    kind: z.literal(VISUAL_APPROVAL_KIND),
    reviewer: text,
    verdict: z.enum(['approved', 'rejected', 'changes-requested']),
    reviewedAt: text.optional(),
    referenceAuthority: text,
    scopes: z.array(z.enum(GATE_KEYS)).min(1),
    designSourceDigest: hash,
    masterSha256: hash,
    exportSha256: hash,
    notes: z.string().optional(),
  })
  .strict();

export const acceptanceLedgerSchema = z
  .object({
    schemaVersion: z.literal(1),
    designPackage: z
      .object({ path: text, sha256: hash, sourceDigest: hash, studioVersion: text })
      .strict(),
    references: z.array(evidence.extend({ id: text })),
    authorityDecisions: z.array(
      z
        .object({
          feature: text,
          sourceIds: z.array(text),
          selectedSourceId: text.optional(),
          authoredChoice: text.optional(),
          rationale: text,
          differences: z.array(text),
        })
        .strict(),
    ),
    artifacts: z.array(
      evidence.extend({
        role: z.enum(['editable-master', 'playout-export', 'supporting']),
        profile: text,
        sourceDigest: hash,
        historicalCompatibility: text.optional(),
      }),
    ),
    deliveryPolicy: deliveryPolicySchema.optional(),
    gates: z
      .object(
        Object.fromEntries(GATE_KEYS.map((key) => [key, gate])) as Record<
          (typeof GATE_KEYS)[number],
          typeof gate
        >,
      )
      .strict(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      new Set(value.authorityDecisions.map((decision) => decision.feature)).size !==
      value.authorityDecisions.length
    )
      ctx.addIssue({
        code: 'custom',
        path: ['authorityDecisions'],
        message: 'Resolve one authority decision per feature.',
      });
    const ids = value.references.map((reference) => reference.id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({
        code: 'custom',
        path: ['references'],
        message: 'Reference IDs must be unique.',
      });
    value.authorityDecisions.forEach((decision, index) => {
      if (Boolean(decision.selectedSourceId) === Boolean(decision.authoredChoice))
        ctx.addIssue({
          code: 'custom',
          path: ['authorityDecisions', index],
          message: 'Choose exactly one selected source or explicit authored choice.',
        });
      if (
        decision.sourceIds.some((id) => !ids.includes(id)) ||
        (decision.selectedSourceId && !decision.sourceIds.includes(decision.selectedSourceId))
      )
        ctx.addIssue({
          code: 'custom',
          path: ['authorityDecisions', index],
          message: 'Authority must resolve declared reference IDs.',
        });
    });
  });
export type AcceptanceLedger = z.infer<typeof acceptanceLedgerSchema>;
export type VisualApproval = z.infer<typeof visualApprovalSchema>;
export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function verifiedFile(root: string, item: { path: string; sha256: string }) {
  if (
    path.isAbsolute(item.path) ||
    /^[a-z]:/i.test(item.path) ||
    item.path.split(/[\\/]/).includes('..')
  )
    throw new Error(`Evidence path must be repository-relative: ${item.path}`);
  const requested = path.resolve(root, item.path);
  const real = await fs.realpath(requested);
  const relative = path.relative(root, real);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
    throw new Error(`Evidence escapes repository: ${item.path}`);
  if (!(await fs.stat(real)).isFile())
    throw new Error(`Evidence must be a regular file: ${item.path}`);
  const bytes = await fs.readFile(real);
  if (sha256(bytes) !== item.sha256) throw new Error(`Evidence SHA256 mismatch: ${item.path}`);
  return bytes;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}
function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function asRecords(value: unknown): Record<string, unknown>[] {
  return asArray(value)
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== undefined);
}

const REPORT_GATE_FIELD: Record<Exclude<GateKey, 'visual'>, string> = {
  numericModel: 'numeric',
  dataSchema: 'data',
  browserFonts: 'browser',
  runtime: 'runtime',
  certificationArtifacts: 'certification',
};
const REPORT_GATE_PASS: Record<Exclude<GateKey, 'visual'>, readonly string[]> = {
  numericModel: ['pass'],
  dataSchema: ['pass'],
  browserFonts: ['pass', 'capture-observed-review-required'],
  runtime: ['pass', 'methods-executed-roundtrip-review-required'],
  certificationArtifacts: ['pass', 'project-certified'],
};
const MACHINE_CLOSED: Record<string, true> = { pass: true, 'project-certified': true };
const UNCLOSED_RUNTIME_CASES: Record<string, true> = {
  fail: true,
  'not-tested': true,
  'not-declared': true,
  'not-run': true,
};

function assertReportIdentity(report: Record<string, unknown>, ledger: AcceptanceLedger): void {
  const sourceDigest =
    asString(asRecord(report.delivery)?.designSourceDigest) ??
    asString(asRecord(asRecord(report.design)?.target)?.sourceDigest) ??
    asString(report.sourceDigest);
  const studioVersion =
    asString(asRecord(report.delivery)?.studioVersion) ??
    asString(asRecord(asRecord(report.design)?.target)?.studioVersion) ??
    asString(report.studioVersion);
  const designSha =
    asString(asRecord(report.design)?.sha256) ??
    asString(asRecord(asRecord(report.design)?.inputArtifact)?.sha256);
  if (sourceDigest !== ledger.designPackage.sourceDigest)
    throw new Error('Gate report source digest is stale.');
  if (studioVersion !== ledger.designPackage.studioVersion)
    throw new Error('Gate report Studio version is stale.');
  if (designSha !== ledger.designPackage.sha256)
    throw new Error('Gate report design hash is stale.');
}

function assertProfile(value: string): ExportProfileMode {
  if (value === 'realtime' || value === 'non-realtime' || value === 'dual') return value;
  throw new Error(`Unsupported artifact delivery profile: ${value}`);
}

/** Parse the delivered editable master with the canonical native project validator; JSON alone is not a project. */
async function inspectMasterProject(bytes: Uint8Array, label: string): Promise<Project> {
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch {
    throw new Error(`${label} is not valid JSON.`);
  }
  let result: { valid: boolean; errors: string[] };
  try {
    result = validateProject(raw as Project);
  } catch (error) {
    throw new Error(
      `${label} failed native project validation: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!result.valid)
    throw new Error(
      `${label} failed native project validation: ${result.errors.slice(0, 3).join('; ')}`,
    );
  return raw as Project;
}

/** Read the delivered export as a real archive: one manifest entry, main.js, official-schema manifest. */
async function inspectExportManifest(bytes: Uint8Array, label: string): Promise<OGrafManifest> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error(`${label} is not a readable ZIP archive.`);
  }
  const files = Object.values(zip.files).filter((file) => !file.dir);
  const manifests = files.filter((file) => file.name.endsWith('.ograf.json'));
  if (manifests.length !== 1)
    throw new Error(`${label} must contain exactly one .ograf.json manifest.`);
  if (!files.some((file) => file.name === 'main.js'))
    throw new Error(`${label} is missing main.js.`);
  const manifestFile = manifests[0]!;
  let manifest: unknown;
  try {
    manifest = JSON.parse(await manifestFile.async('string'));
  } catch {
    throw new Error(`${label} manifest is not valid JSON.`);
  }
  const result = validateManifest(manifest);
  if (!result.valid)
    throw new Error(
      `${label} manifest fails the official OGraf schema: ${result.errors.slice(0, 3).join('; ')}`,
    );
  const mainJs = await zip.file('main.js')!.async('string');
  if (!mainJs.trim()) throw new Error(`${label} main.js is empty.`);
  return manifest as OGrafManifest;
}

/** The export derives its id from the master project id plus the profile suffix; both must describe one scene. */
function assertCommonSceneIdentity(
  master: Project,
  manifest: OGrafManifest,
  profile: ExportProfileMode,
): void {
  if (manifest.id !== `${master.id}${getExportProfile(profile).graphicIdSuffix}`)
    throw new Error('Master and export scene identity differ.');
  if (manifest.name !== master.name) throw new Error('Master and export scene names differ.');
  if (manifest.version !== undefined && manifest.version !== master.version)
    throw new Error('Master and export versions differ.');
  const realtime = profile !== 'non-realtime';
  const nonRealtime = profile !== 'realtime';
  if (manifest.supportsRealTime !== realtime || manifest.supportsNonRealTime !== nonRealtime)
    throw new Error('Export profile flags differ from the declared delivery profile.');
  if (manifest.main !== 'main.js') throw new Error('Export manifest main must be main.js.');
}

/** FINAL closure: structured machine reports bound to exact identities, consumed inner failures, and explicit human scope. */
async function verifyFinalAcceptance(
  ledger: AcceptanceLedger,
  designRaw: Record<string, unknown>,
  bytes: Map<string, Buffer>,
): Promise<void> {
  const designProfile = asString(asRecord(designRaw.delivery)?.profile);
  if (
    designProfile &&
    ledger.artifacts.some(
      (artifact) => artifact.role !== 'supporting' && artifact.profile !== designProfile,
    )
  )
    throw new Error('Artifact profile differs from design delivery profile.');
  if (!ledger.references.length || !ledger.authorityDecisions.length)
    throw new Error('Acceptance requires references and explicit authority decisions.');
  const policy = ledger.deliveryPolicy;
  if (!policy)
    throw new Error(
      'Acceptance requires an explicit deliveryPolicy for whole-output transparency and motion.',
    );
  const masterArtifact = ledger.artifacts.find((artifact) => artifact.role === 'editable-master');
  const exportArtifact = ledger.artifacts.find((artifact) => artifact.role === 'playout-export');
  if (!masterArtifact) throw new Error('Missing delivery artifact: editable-master');
  if (!exportArtifact) throw new Error('Missing delivery artifact: playout-export');
  const profile = assertProfile(exportArtifact.profile);
  const masterBytes = bytes.get(masterArtifact.path);
  const exportBytes = bytes.get(exportArtifact.path);
  if (!masterBytes || !exportBytes) throw new Error('Delivery artifacts were not verified.');
  const master = await inspectMasterProject(masterBytes, masterArtifact.path);
  const manifest = await inspectExportManifest(exportBytes, exportArtifact.path);
  assertCommonSceneIdentity(master, manifest, profile);

  for (const key of GATE_KEYS) {
    const value = ledger.gates[key];
    if (value.status !== 'pass') throw new Error(`Acceptance gate remains ${value.status}: ${key}`);
    if (!value.evidence.length)
      throw new Error(`Acceptance gate requires evidence and justified exclusions: ${key}`);
  }

  const reports = new Map<string, Record<string, unknown>>();
  const reportFor = (itemPath: string): Record<string, unknown> => {
    const cached = reports.get(itemPath);
    if (cached) return cached;
    const raw = bytes.get(itemPath);
    if (!raw) throw new Error(`Gate evidence was not verified: ${itemPath}`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new Error(`Gate evidence is not JSON: ${itemPath}`);
    }
    const record = asRecord(parsed);
    if (!record) throw new Error(`Gate evidence is not a JSON object: ${itemPath}`);
    reports.set(itemPath, record);
    return record;
  };

  for (const key of [
    'numericModel',
    'dataSchema',
    'browserFonts',
    'runtime',
    'certificationArtifacts',
  ] as const) {
    const item = ledger.gates[key].evidence.find(
      (candidate) => candidate.kind === NATIVE_REPORT_KIND,
    );
    if (!item) throw new Error(`Gate ${key} requires a ${NATIVE_REPORT_KIND} evidence record.`);
    const report = reportFor(item.path);
    assertReportIdentity(report, ledger);
    const reportGate = asString(asRecord(report.gates)?.[REPORT_GATE_FIELD[key]]);
    if (!REPORT_GATE_PASS[key].includes(reportGate ?? ''))
      throw new Error(
        `Gate ${key} is not machine-closed by its structured report (${reportGate ?? 'missing'}).`,
      );

    if (key === 'numericModel') {
      const checks = asRecords(asRecord(report.native)?.checks);
      const expected = asArray(designRaw.checks).length;
      if (checks.length !== expected)
        throw new Error(
          `Numeric gate report covers ${checks.length} checks but the design declares ${expected}.`,
        );
      if (checks.some((check) => check.pass !== true))
        throw new Error('Numeric gate report contains a failing native check.');
    }
    if (key === 'dataSchema') {
      const dataCases = asRecords(asRecord(report.native)?.dataCases);
      const expected = asArray(designRaw.dataCases).length;
      if (dataCases.length !== expected)
        throw new Error(
          `Data gate report covers ${dataCases.length} cases but the design declares ${expected}.`,
        );
      if (dataCases.some((dataCase) => dataCase.pass !== true))
        throw new Error('Data gate report contains a failing native data case.');
    }
    if (key === 'runtime') {
      const runtime = asRecord(report.runtimeEvidence);
      if (!runtime) throw new Error('Runtime gate report lacks runtimeEvidence aggregation.');
      if (asArray(runtime.failed).length)
        throw new Error('Runtime evidence reports inner failures.');
      if (asArray(runtime.notTested).length)
        throw new Error('Runtime evidence reports untested applicable gates.');
      const cases = asRecords(runtime.cases);
      for (const entry of cases)
        if (
          entry.applicable === true &&
          UNCLOSED_RUNTIME_CASES[asString(entry.status) ?? ''] === true
        )
          throw new Error(
            `Runtime case is not closed: ${asString(entry.name) ?? 'unknown'} (${asString(entry.status) ?? 'missing'}).`,
          );
      const requiredMotion = policy.requiredMotionCases.length
        ? policy.requiredMotionCases
        : asArray(asRecord(designRaw.runtimeCases)?.updates)
            .map((update) => asString(asRecord(update)?.name))
            .filter((name): name is string => Boolean(name));
      for (const name of requiredMotion) {
        const entry = cases.find((candidate) => asString(candidate.name) === name);
        if (
          !entry ||
          entry.applicable !== true ||
          UNCLOSED_RUNTIME_CASES[asString(entry.status) ?? ''] === true
        )
          throw new Error(`Required motion case is not closed: ${name}`);
      }
      for (const phase of policy.requiredWholeOutputTransparencyPhases) {
        const transparency = asRecord(asRecord(report.runtimeRoundTrip)?.transparencyAcceptance);
        if (asString(transparency?.status) !== 'pass')
          throw new Error(
            'Required whole-output transparency is not closed by passing exported-runtime evidence.',
          );
        const check = asRecords(transparency?.checks).find(
          (candidate) => asString(candidate.phase) === phase,
        );
        if (asString(check?.status) !== 'pass')
          throw new Error(`Required whole-output transparency phase is not closed: ${phase}`);
      }
    }
    if (key === 'certificationArtifacts') {
      if (asRecord(asRecord(report.certification)?.certification)?.valid !== true)
        throw new Error('Certification report does not record certification.valid=true.');
      const delivery = asRecord(report.delivery);
      if (
        !delivery ||
        delivery.identityConsistent !== true ||
        delivery.masterHashMatchesReceipt !== true ||
        delivery.exportHashMatchesReceipt !== true
      )
        throw new Error('Certification report does not bind the delivered artifact identities.');
      if (
        asString(delivery.masterSha256) !== masterArtifact.sha256 ||
        asString(delivery.exportSha256) !== exportArtifact.sha256
      )
        throw new Error('Delivered artifact identity differs from the certified report.');
      const reported = asRecords(report.artifacts);
      if (
        !reported.some(
          (entry) =>
            asString(entry.kind) === 'editable-master' &&
            asString(entry.sha256) === masterArtifact.sha256,
        )
      )
        throw new Error('Certification report does not identify the delivered editable master.');
      if (
        !reported.some(
          (entry) =>
            asString(entry.kind) === 'Studio-exported-package' &&
            asString(entry.sha256) === exportArtifact.sha256,
        )
      )
        throw new Error('Certification report does not identify the delivered playout export.');
    }
  }

  const visualItem = ledger.gates.visual.evidence.find(
    (candidate) => candidate.kind === VISUAL_APPROVAL_KIND,
  );
  if (!visualItem)
    throw new Error(`Visual gate requires a ${VISUAL_APPROVAL_KIND} evidence record.`);
  const visualBytes = bytes.get(visualItem.path);
  if (!visualBytes) throw new Error('Visual approval evidence was not verified.');
  let approvalRaw: unknown;
  try {
    approvalRaw = JSON.parse(visualBytes.toString('utf8'));
  } catch {
    throw new Error('Visual approval record is not JSON.');
  }
  const parsedApproval = visualApprovalSchema.safeParse(approvalRaw);
  if (!parsedApproval.success)
    throw new Error(
      `Visual approval record is malformed: ${parsedApproval.error.issues[0]?.message ?? 'invalid'}`,
    );
  const approval = parsedApproval.data;
  if (approval.verdict !== 'approved')
    throw new Error(`Visual approval verdict is ${approval.verdict}.`);
  if (!new Set(ledger.references.map((reference) => reference.id)).has(approval.referenceAuthority))
    throw new Error('Visual approval names an undeclared reference authority.');
  if (approval.designSourceDigest !== ledger.designPackage.sourceDigest)
    throw new Error('Visual approval is bound to a stale design source.');
  if (
    approval.masterSha256 !== masterArtifact.sha256 ||
    approval.exportSha256 !== exportArtifact.sha256
  )
    throw new Error('Visual approval is bound to different delivery identities.');
  const requiredScopes = new Set<GateKey>(['visual']);
  for (const key of [
    'numericModel',
    'dataSchema',
    'browserFonts',
    'runtime',
    'certificationArtifacts',
  ] as const) {
    const report = reports.get(
      ledger.gates[key].evidence.find((candidate) => candidate.kind === NATIVE_REPORT_KIND)!.path,
    );
    if (MACHINE_CLOSED[asString(asRecord(report?.gates)?.[REPORT_GATE_FIELD[key]]) ?? ''] !== true)
      requiredScopes.add(key);
  }
  for (const scope of requiredScopes)
    if (!approval.scopes.includes(scope))
      throw new Error(`Visual approval scope is missing: ${scope}.`);
}

/** Integrity is checked separately from authoring readiness; final closure is not inferred from file identity alone. */
export async function checkAcceptanceLedger(options: {
  repoRoot: string;
  ledger: unknown;
  sourceDigest: string;
  studioVersion: string;
  requireAccepted?: boolean;
  inputPath?: string;
}) {
  const ledger = acceptanceLedgerSchema.parse(options.ledger);
  const root = await fs.realpath(options.repoRoot);
  if (
    ledger.designPackage.sourceDigest !== options.sourceDigest ||
    ledger.designPackage.studioVersion !== options.studioVersion
  )
    throw new Error('Ledger source identity is stale.');
  if (
    options.inputPath &&
    path.resolve(root, ledger.designPackage.path) !== path.resolve(options.inputPath)
  )
    throw new Error('Ledger identifies a different design input.');
  for (const artifact of ledger.artifacts) {
    if (
      artifact.sourceDigest !== ledger.designPackage.sourceDigest &&
      !artifact.historicalCompatibility
    )
      throw new Error('Historical artifact requires explicit reviewed source compatibility.');
    if (artifact.role === 'editable-master' && !artifact.path.endsWith('.ogs'))
      throw new Error('Editable master must be an .ogs artifact.');
    if (artifact.role === 'playout-export' && !artifact.path.endsWith('.ograf.zip'))
      throw new Error('Playout export must be an .ograf.zip artifact.');
  }
  const unique = new Map<string, { path: string; sha256: string }>();
  for (const item of [
    ledger.designPackage,
    ...ledger.references,
    ...ledger.artifacts,
    ...GATE_KEYS.flatMap((key) => ledger.gates[key].evidence),
  ])
    if (!unique.has(item.path)) unique.set(item.path, item);
  const bytes = new Map<string, Buffer>();
  for (const item of unique.values()) bytes.set(item.path, await verifiedFile(root, item));
  const raw = JSON.parse(bytes.get(ledger.designPackage.path)!.toString('utf8')) as Record<
    string,
    unknown
  >;
  const target = asRecord(raw.target);
  if (
    asString(target?.sourceDigest) !== ledger.designPackage.sourceDigest ||
    asString(target?.studioVersion) !== ledger.designPackage.studioVersion
  )
    throw new Error('Design and ledger target identities differ.');
  if (options.requireAccepted) await verifyFinalAcceptance(ledger, raw, bytes);
  return {
    status: options.requireAccepted
      ? 'DECLARED_ACCEPTANCE_INTEGRITY_VERIFIED'
      : 'EVIDENCE_INTEGRITY_VERIFIED',
    scope:
      'File identity and declared review records; does not independently certify renderer behavior or visual quality.',
    ledger,
  };
}

export function pendingAcceptanceLedger(
  designPath: string,
  designBytes: Uint8Array,
  target: { sourceDigest: string; studioVersion: string },
): AcceptanceLedger {
  return acceptanceLedgerSchema.parse({
    schemaVersion: 1,
    designPackage: {
      path: designPath,
      sha256: sha256(designBytes),
      sourceDigest: target.sourceDigest,
      studioVersion: target.studioVersion,
    },
    references: [],
    authorityDecisions: [],
    deliveryPolicy: { requiredWholeOutputTransparencyPhases: [], requiredMotionCases: [] },
    artifacts: [],
    gates: Object.fromEntries(GATE_KEYS.map((key) => [key, { status: 'pending', evidence: [] }])),
  });
}

export async function readAcceptanceLedger(
  repoRoot: string,
  relativePath: string,
): Promise<unknown> {
  if (
    path.isAbsolute(relativePath) ||
    /^[a-z]:/i.test(relativePath) ||
    relativePath.split(/[\\/]/).includes('..')
  )
    throw new Error('Ledger path must be repository-relative.');
  const root = await fs.realpath(repoRoot);
  const real = await fs.realpath(path.resolve(root, relativePath));
  const relative = path.relative(root, real);
  if (
    relative === '..' ||
    relative.startsWith('..' + path.sep) ||
    path.isAbsolute(relative) ||
    !(await fs.stat(real)).isFile()
  )
    throw new Error('Ledger must be a regular file inside the repository.');
  return JSON.parse(await fs.readFile(real, 'utf8'));
}
