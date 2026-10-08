import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { DOMAIN_KEYS } from './coverage';
import { isPathInside } from './project-root';

export const MATRIX_DOMAINS = DOMAIN_KEYS;
export type MatrixDomain = (typeof MATRIX_DOMAINS)[number];
export type EvidenceKind =
  | 'source'
  | 'mcp-schema'
  | 'test'
  | 'guide'
  | 'example'
  | 'browser'
  | 'artifact'
  | 'execution-record';
export type EvidenceStatus =
  | 'source-backed'
  | 'schema-exposed'
  | 'source-tested'
  | 'verified'
  | 'unverified'
  | 'blocked'
  | 'unsupported';
export type StageName =
  'source' | 'mcp' | 'editor' | 'persistence' | 'compileExport' | 'runtime' | 'reimport';

export interface EvidenceRef {
  path: string;
  kind: EvidenceKind;
  note?: string;
}
export interface ExecutionRecordRef {
  path: string;
  sha256: string;
}
export interface BoundedExecutionEvidence {
  capabilityIds: string[];
  status: 'source-tested' | 'verified';
  executionRecord: ExecutionRecordRef;
}
export interface StageEvidence {
  status: EvidenceStatus;
  refs: EvidenceRef[];
  note: string;
  executionRecord?: ExecutionRecordRef;
  /** Reviewed capability slices never promote the whole-family stage status. */
  boundedExecutions?: BoundedExecutionEvidence[];
}
export interface FamilyDecision {
  domain: MatrixDomain;
  capabilities: string[];
  summary: string;
  stages: Record<StageName, StageEvidence>;
  references: EvidenceRef[];
  gaps: { guide: string[]; example: string[]; test: string[] };
}
export interface EvidenceOverlay {
  formatVersion: 1;
  decisions: FamilyDecision[];
}
export interface ReviewedEvidenceDecisionFile {
  formatVersion: 1;
  provenance: string;
  domains: Array<{ domain: MatrixDomain; capabilities: string[]; sourceTest: string }>;
  stages: Record<string, { status: EvidenceStatus; evidence: string | null }>;
  sourceTestMeaning: string;
  guideExampleTestGaps: string;
}

export interface NativeInventory {
  sourceIdentity: { commit: string | null; sourceDigest: string; studioVersion: string };
  operations: Array<{ type: string; domain?: string; required?: string[]; inputKeys?: string[] }>;
  elementTypes: string[];
  elementProperties: Record<
    string,
    Array<{ name: string; type?: string; optional?: boolean; source?: string; line?: number }>
  >;
  fieldTypes: string[];
  featureNames: string[];
}

interface StructuredExecutionEvidence {
  format: 'ograf-evidence-run/v1';
  sourceDigest: string;
  capabilityIds: string[];
  stage: StageName;
  status: 'source-tested' | 'verified';
  executedAt: string;
  action: string;
  subject: {
    path: string;
    sha256: string;
    role:
      | 'test-run'
      | 'mcp-run'
      | 'editor-capture'
      | 'ogs-project'
      | 'compile-output'
      | 'runtime-output'
      | 'reimport-report';
  };
}

export function inventoryFromGenerated(
  featureIndex: any,
  capabilities: any,
  sourceTypes: any,
  sourceIdentity: NativeInventory['sourceIdentity'],
): NativeInventory {
  if (
    !Array.isArray(featureIndex.operations) ||
    !featureIndex.elementTypes ||
    !featureIndex.fieldTypes
  )
    throw new Error('Generated feature index is missing operations, elementTypes or fieldTypes.');
  if (featureIndex.sourceDigest !== sourceIdentity.sourceDigest)
    throw new Error(
      `Generated feature index sourceDigest mismatch: ${featureIndex.sourceDigest ?? '(missing)'} != current source ${sourceIdentity.sourceDigest}.`,
    );
  if (featureIndex.studioVersion !== sourceIdentity.studioVersion)
    throw new Error(
      `Generated feature index studioVersion mismatch: ${featureIndex.studioVersion ?? '(missing)'} != current source ${sourceIdentity.studioVersion}.`,
    );
  if (!capabilities || typeof capabilities !== 'object')
    throw new Error('Generated capabilities sections are required.');
  for (const [name, artifact] of [
    ['capabilities', capabilities],
    ['source-types', sourceTypes],
  ] as const) {
    if (
      artifact?.sourceDigest !== undefined &&
      artifact.sourceDigest !== sourceIdentity.sourceDigest
    )
      throw new Error(
        `Generated ${name} sourceDigest mismatch: ${artifact.sourceDigest} != current source ${sourceIdentity.sourceDigest}.`,
      );
    if (
      artifact?.studioVersion !== undefined &&
      artifact.studioVersion !== sourceIdentity.studioVersion
    )
      throw new Error(
        `Generated ${name} studioVersion mismatch: ${artifact.studioVersion} != current source ${sourceIdentity.studioVersion}.`,
      );
  }
  return {
    sourceIdentity,
    operations: featureIndex.operations.map((op: any) => ({
      type: op.type,
      domain: op.domain,
      required: op.required ?? [],
      inputKeys: op.inputKeys ?? [],
    })),
    elementTypes: [...featureIndex.elementTypes],
    elementProperties: sourceTypes.elementFields ?? {},
    fieldTypes: [...featureIndex.fieldTypes],
    featureNames: Object.keys(capabilities).filter(
      (key) =>
        ![
          'protocolVersion',
          'defaultSessionId',
          'elementTypes',
          'paintSchemas',
          'elementSchemas',
          'animatableProperties',
          'animatablePropertyPatterns',
          'easingPresets',
          'layerMotion',
          'blendModes',
        ].includes(key),
    ),
  };
}

function stage(status: EvidenceStatus, refs: EvidenceRef[], note: string): StageEvidence {
  return { status, refs, note };
}
const source = (path: string, note?: string): EvidenceRef => ({ path, kind: 'source', note });
const mcp = (path: string, note?: string): EvidenceRef => ({ path, kind: 'mcp-schema', note });
const test = (path: string, note?: string): EvidenceRef => ({ path, kind: 'test', note });

/** Reviewed overlay: source and schema claims only. Browser, artifact, and round-trip results remain unverified. */
export const REVIEWED_EVIDENCE_OVERLAY: EvidenceOverlay = {
  formatVersion: 1,
  decisions: [
    [
      'visualStructure',
      'Composition, layer ordering, grouping, guides, layout, transforms and timeline organization.',
      [
        'add_canvas_guide',
        'set_composition',
        'set_composition_layout',
        'set_layer_layout',
        'update_transform',
        'group_layers',
        'reorder_layers',
      ],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/safeAreas.test.ts',
    ],
    [
      'elements',
      'Native rectangle, ellipse, text, image, path, pattern, image-sequence and Lottie elements; recipes expand into editable layers.',
      [
        'add_layer',
        'update_element',
        'create_lower_third',
        'create_scoreboard',
        'create_ticker',
        'create_bug',
        'create_clock',
      ],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/semanticRecipes.test.ts',
    ],
    [
      'typography',
      'Text content, font, runs, fitting and text animation are element properties, not a separate operation family.',
      ['add_layer', 'update_element'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/richText.test.ts',
    ],
    [
      'paintEffects',
      'Element paints, strokes, effects and blend behavior are modeled in scene types and operation schemas.',
      ['add_effect', 'update_effect', 'update_effects', 'add_layer', 'update_element'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/effectStack.test.ts',
    ],
    [
      'brandKit',
      'Design tokens and style packs support reusable paint and style decisions; references are authoring metadata.',
      ['upsert_design_token', 'bind_design_token', 'apply_style_pack'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/designSystem.test.ts',
    ],
    [
      'data',
      'Typed fields and layer bindings connect operator-supplied values to native element properties.',
      ['add_data_field', 'set_layer_binding', 'set_layer_bindings'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/projectSource.test.ts',
    ],
    [
      'repeatedData',
      'Repeaters, runtime collections and reusable components model repeated or reusable authored groups.',
      ['create_repeater', 'create_runtime_collection', 'save_component', 'instantiate_component'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/components.test.ts',
    ],
    [
      'timelineMotion',
      'Lifecycle steps, property tracks, easing, loops and motion are represented by native authoring operations.',
      [
        'add_lifecycle_step',
        'set_transition',
        'set_property_track',
        'set_layer_loop',
        'set_layer_motion',
      ],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/layerAnimation.test.ts',
    ],
    [
      'rulesActions',
      'Visual rules and custom actions are modeled as native scene behavior; execution semantics require runtime evidence.',
      ['set_layer_visual_rules', 'add_custom_action', 'update_custom_action'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/visualRules.test.ts',
    ],
    [
      'assetsMedia',
      'Registry assets, media cues, image sequences and Lottie documents have native declarations and operations.',
      ['add_asset', 'add_media_cue', 'update_media_cue'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/mediaCue.test.ts',
    ],
    [
      'advancedRendering',
      'Masks, paths, tiling patterns, lighting and shader paint are authored through model properties and operations.',
      ['edit_path', 'set_layer_mask', 'set_tiling_pattern', 'set_layer_lighting'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/masking.test.ts',
    ],
    [
      'delivery',
      'Project metadata and declared save, validation, certification and package-export tools exist; no live artifact claim is made.',
      ['set_project_metadata'],
      'packages/scene-model/src/types.ts',
      'packages/agent-tools/src/schemas.ts',
      'packages/scene-model/src/playoutCompatibility.test.ts',
    ],
  ].map(([domain, summary, capabilities, sourcePath, mcpPath, testPath]) => {
    const refs = [source(sourcePath as string), mcp(mcpPath as string), test(testPath as string)];
    const ops = capabilities as string[];
    const stages: Record<StageName, StageEvidence> = {
      source: stage(
        'source-backed',
        [refs[0]!, refs[2]!],
        'Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback.',
      ),
      mcp: stage(
        'schema-exposed',
        [refs[1]!],
        'Operation shape is exposed by the MCP schema; this does not assert a live server/session call.',
      ),
      editor: stage(
        'unverified',
        [],
        'Current editor interaction and resulting state have not been captured for this family.',
      ),
      persistence: stage(
        'unverified',
        [],
        'No identified current .ogs artifact is attached as evidence.',
      ),
      compileExport: stage(
        'unverified',
        [],
        'No current compile/export artifact or certification result is attached.',
      ),
      runtime: stage(
        'unverified',
        [],
        'Types and source tests do not establish rendered playback.',
      ),
      reimport: stage('unverified', [], 'No current export/re-import comparison is attached.'),
    };
    return {
      domain: domain as MatrixDomain,
      capabilities: ops,
      summary: summary as string,
      stages,
      references: refs,
      gaps: { guide: [], example: [], test: [] },
    };
  }),
};

/** Join the checked-in reviewed family decisions to evidence notes and stage defaults. */
export function overlayFromDecisionFile(file: ReviewedEvidenceDecisionFile): EvidenceOverlay {
  if (file.formatVersion !== 1 || !Array.isArray(file.domains))
    throw new Error('Unsupported evidence-decision file.');
  const configuredStages: Record<StageName, EvidenceStatus> = {
    source: 'source-backed',
    mcp: 'schema-exposed',
    editor: 'unverified',
    persistence: 'unverified',
    compileExport: 'unverified',
    runtime: 'unverified',
    reimport: 'unverified',
  };
  for (const [name, expected] of Object.entries(configuredStages)) {
    if (file.stages?.[name]?.status !== expected)
      throw new Error(
        `Decision file stage ${name} must remain ${expected} until a per-family hashed execution record is reviewed.`,
      );
  }
  const byDomain = new Map(file.domains.map((item) => [item.domain, item]));
  if (
    file.domains.length !== MATRIX_DOMAINS.length ||
    byDomain.size !== MATRIX_DOMAINS.length ||
    MATRIX_DOMAINS.some((domain) => !byDomain.has(domain))
  )
    throw new Error(
      'Decision file must contain each of the 12 domain IDs exactly once, with no duplicate rows.',
    );
  return {
    formatVersion: 1,
    decisions: REVIEWED_EVIDENCE_OVERLAY.decisions.map((base) => {
      const item = byDomain.get(base.domain)!;
      if (
        !Array.isArray(item.capabilities) ||
        typeof item.sourceTest !== 'string' ||
        !item.sourceTest
      )
        throw new Error(`Incomplete reviewed decision for ${base.domain}.`);
      const testRef = { path: item.sourceTest, kind: 'test' as const };
      const references = [...base.references.filter((ref) => ref.kind !== 'test'), testRef];
      const stages = {
        ...base.stages,
        source: { ...base.stages.source, refs: [base.stages.source.refs[0]!, testRef] },
      };
      return { ...base, capabilities: [...item.capabilities], stages, references };
    }),
  };
}

export function validateEvidenceMatrix(
  overlay: EvidenceOverlay,
  inventory: NativeInventory,
  repositoryFiles: Iterable<string>,
  readFile?: (path: string) => string | Buffer,
  reviewedExecutionRecordHashes: Iterable<string> = [],
): string[] {
  const errors: string[] = [];
  const files = new Set([...repositoryFiles].map((file) => file.replaceAll('\\', '/')));
  const actualOps = new Set(inventory.operations.map((op) => op.type));
  const seen = new Set<string>();
  for (const decision of overlay.decisions) {
    if (!MATRIX_DOMAINS.includes(decision.domain))
      errors.push(`Unknown domain: ${decision.domain}`);
    if (seen.has(decision.domain)) errors.push(`Duplicate decision: ${decision.domain}`);
    seen.add(decision.domain);
    for (const capability of decision.capabilities)
      if (!actualOps.has(capability))
        errors.push(`${decision.domain}: stale capability ${capability}`);
    for (const [name, item] of Object.entries(decision.stages) as [StageName, StageEvidence][]) {
      if (item.status === 'source-tested' || item.status === 'verified') {
        const evidenceError = validateExecutionRecord(
          item.executionRecord,
          decision,
          name,
          item.status,
          inventory,
          files,
          readFile,
          new Set(reviewedExecutionRecordHashes),
        );
        if (evidenceError) errors.push(`${decision.domain}.${name}: ${evidenceError}`);
      }
      if (item.boundedExecutions !== undefined && !Array.isArray(item.boundedExecutions)) {
        errors.push(`${decision.domain}.${name}: boundedExecutions must be an array`);
        continue;
      }
      for (const [index, bounded] of (item.boundedExecutions ?? []).entries()) {
        const prefix = `${decision.domain}.${name}.boundedExecutions[${index}]`;
        if (
          !bounded ||
          !Array.isArray(bounded.capabilityIds) ||
          bounded.capabilityIds.length === 0 ||
          bounded.capabilityIds.some(
            (id) => typeof id !== 'string' || !decision.capabilities.includes(id),
          ) ||
          new Set(bounded.capabilityIds).size !== bounded.capabilityIds.length
        ) {
          errors.push(`${prefix}: capabilityIds must be a nonempty unique subset of this family`);
          continue;
        }
        if (bounded.status !== 'source-tested' && bounded.status !== 'verified') {
          errors.push(`${prefix}: status must be source-tested or verified`);
          continue;
        }
        const evidenceError = validateExecutionRecord(
          bounded.executionRecord,
          { ...decision, capabilities: bounded.capabilityIds },
          name,
          bounded.status,
          inventory,
          files,
          readFile,
          new Set(reviewedExecutionRecordHashes),
        );
        if (evidenceError) errors.push(`${prefix}: ${evidenceError}`);
      }
    }
    for (const ref of [
      ...decision.references,
      ...Object.values(decision.stages).flatMap((item) => item.refs),
    ])
      if (!files.has(ref.path.replaceAll('\\', '/')))
        errors.push(`${decision.domain}: missing evidence reference ${ref.path}`);
  }
  for (const domain of MATRIX_DOMAINS)
    if (!seen.has(domain)) errors.push(`Missing domain decision: ${domain}`);
  return errors;
}

function validateExecutionRecord(
  reference: ExecutionRecordRef | undefined,
  decision: FamilyDecision,
  stageName: StageName,
  status: 'source-tested' | 'verified',
  inventory: NativeInventory,
  files: Set<string>,
  readFile?: (path: string) => string | Buffer,
  reviewedExecutionRecordHashes: Set<string> = new Set(),
): string | undefined {
  if (!reference)
    return `${status} requires a hashed structured execution record; a test/browser label or file reference is not proof`;
  if ((status === 'source-tested') !== (stageName === 'source'))
    return `status ${status} is invalid for stage ${stageName}`;
  const recordPath = reference.path.replaceAll('\\', '/');
  if (!isSafeRepoPath(recordPath))
    return `execution record path escapes repository root: ${recordPath}`;
  if (!files.has(recordPath)) return `missing execution record ${recordPath}`;
  if (!readFile) return 'cannot validate execution record without reading the referenced file';
  try {
    const contents = readFile(recordPath);
    const actualRecordHash = sha256(contents);
    if (actualRecordHash !== reference.sha256)
      return `execution record hash mismatch for ${recordPath}`;
    if (!reviewedExecutionRecordHashes.has(actualRecordHash))
      return `execution record ${actualRecordHash} is not in reviewedExecutionRecordHashes; hashes establish byte consistency, not execution truth`;
    const evidence = JSON.parse(
      typeof contents === 'string' ? contents : contents.toString('utf8'),
    ) as StructuredExecutionEvidence;
    if (evidence.format !== 'ograf-evidence-run/v1') return 'unsupported execution evidence format';
    if (evidence.sourceDigest !== inventory.sourceIdentity.sourceDigest)
      return 'execution record belongs to a different sourceDigest';
    if (evidence.stage !== stageName || evidence.status !== status)
      return 'execution record stage/status does not match the claim';
    if (
      !Array.isArray(evidence.capabilityIds) ||
      [...evidence.capabilityIds].sort().join('\0') !== [...decision.capabilities].sort().join('\0')
    )
      return 'execution record capabilityIds do not exactly match this decision';
    if (!Number.isFinite(Date.parse(evidence.executedAt)) || !evidence.action?.trim())
      return 'execution record lacks a valid execution time or action';
    const subjectPath = evidence.subject?.path?.replaceAll('\\', '/');
    const roleByStage: Record<StageName, StructuredExecutionEvidence['subject']['role']> = {
      source: 'test-run',
      mcp: 'mcp-run',
      editor: 'editor-capture',
      persistence: 'ogs-project',
      compileExport: 'compile-output',
      runtime: 'runtime-output',
      reimport: 'reimport-report',
    };
    if (evidence.subject?.role !== roleByStage[stageName])
      return `execution subject role must be ${roleByStage[stageName]}`;
    if (!subjectPath || !isSafeRepoPath(subjectPath) || !files.has(subjectPath))
      return `missing hashed subject file ${subjectPath ?? '(missing)'}`;
    if (sha256(readFile(subjectPath)) !== evidence.subject.sha256)
      return `subject file hash mismatch for ${subjectPath}`;
    return undefined;
  } catch (error) {
    return `could not validate structured execution record: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function isSafeRepoPath(value: string): boolean {
  return (
    value.length > 0 &&
    !path.isAbsolute(value) &&
    !value.split('/').some((segment) => segment === '..' || segment === '')
  );
}

function sha256(value: string | Buffer): string {
  const hash = createHash('sha256');
  if (typeof value === 'string') hash.update(value, 'utf8');
  else hash.update(value);
  return hash.digest('hex');
}

const NEEDLES: Record<MatrixDomain, string[]> = {
  visualStructure: ['structure', 'layout', 'composition', 'canvas'],
  elements: ['element', 'recipe'],
  typography: ['typography', 'text', 'font'],
  paintEffects: ['paint', 'effect'],
  brandKit: ['brand', 'style', 'token'],
  data: ['data', 'binding'],
  repeatedData: ['repeat', 'repetition', 'component', 'collection'],
  timelineMotion: ['timeline', 'motion', 'animation'],
  rulesActions: ['rule', 'action'],
  assetsMedia: ['asset', 'media', 'lottie'],
  advancedRendering: ['render', 'mask', 'pattern', 'shader'],
  delivery: ['delivery', 'export', 'certif'],
};

/** Generate a truthful inventory and a report of guide/example/test holes from real repository paths. */
export function generateEvidenceMatrix(args: {
  root: string;
  projectsRoot?: string;
  inventory: NativeInventory;
  overlay?: EvidenceOverlay;
  repositoryFiles?: string[];
  reviewedExecutionRecordHashes?: readonly string[];
}) {
  const overlay = args.overlay ?? REVIEWED_EVIDENCE_OVERLAY;
  const allFiles = [
    ...(args.repositoryFiles ?? listRepoFiles(args.root)),
    ...(args.projectsRoot ? listProjectWorkspaceCandidates(args.projectsRoot) : []),
  ];
  const normalized = allFiles.map((p) => p.replaceAll('\\', '/'));
  const decisions = overlay.decisions.map((decision) => {
    const related = normalized.filter((p) =>
      NEEDLES[decision.domain].some((word) => path.basename(p).toLowerCase().includes(word)),
    );
    const tests = related.filter((p) => p.endsWith('.test.ts') || p.endsWith('.spec.ts'));
    const examples = related.filter(
      (p) =>
        p.includes('/examples/') ||
        p.includes('/design-workspaces/') ||
        p.startsWith('design-workspaces/') ||
        /(^|\/)templates\/[^/]+-scenario\.template\.json$/.test(p),
    );
    const guides = related.filter(
      (p) =>
        /(^|\/)([^/]*GUIDE|[^/]*AUTHORING|SKILL\.md)/i.test(p) &&
        !p.endsWith('.test.ts') &&
        guideCoversDomain(args.root, p, decision.domain),
    );
    const explicitTestRef = decision.references.some(
      (ref) => ref.kind === 'test' && filesHave(normalized, ref.path),
    );
    const gaps = {
      guide: guides.length
        ? []
        : [`No guide contains a family-specific field/source section for ${decision.domain}.`],
      example: examples.length
        ? []
        : [
            `No family-specific example/design workspace/native scenario filename matched ${decision.domain}.`,
          ],
      test:
        tests.length || explicitTestRef
          ? []
          : [`No family-specific source test reference was identified for ${decision.domain}.`],
    };
    return { ...decision, gaps };
  });
  const finalOverlay = { ...overlay, decisions };
  const errors = validateEvidenceMatrix(
    finalOverlay,
    args.inventory,
    normalized,
    (relativePath) => {
      const fileRoot =
        args.projectsRoot && relativePath.replaceAll('\\', '/').startsWith('design-workspaces/')
          ? args.projectsRoot
          : args.root;
      const absolute = path.resolve(fileRoot, relativePath);
      const relative = path.relative(fileRoot, absolute);
      if (relative.startsWith('..') || path.isAbsolute(relative))
        throw new Error(`Evidence path escapes repository root: ${relativePath}`);
      const rootReal = fs.realpathSync(fileRoot);
      const actualReal = fs.realpathSync(absolute);
      if (!isPathInside(rootReal, actualReal))
        throw new Error(`Evidence symlink escapes repository root: ${relativePath}`);
      if (!fs.statSync(actualReal).isFile())
        throw new Error(`Evidence path is not a file: ${relativePath}`);
      return fs.readFileSync(actualReal);
    },
    args.reviewedExecutionRecordHashes ?? [],
  );
  if (errors.length)
    throw new Error(`Evidence matrix invalid:\n${errors.map((e) => `- ${e}`).join('\n')}`);
  const capabilitySet = new Set(args.inventory.operations.map((op) => op.type));
  const decisionsByDomain = new Map(decisions.map((decision) => [decision.domain, decision]));
  const missing = [...capabilitySet].filter(
    (op) => !decisions.some((d) => d.capabilities.includes(op)),
  );
  const stale = decisions.flatMap((d) => d.capabilities.filter((op) => !capabilitySet.has(op)));
  const report = {
    formatVersion: 1,
    sourceIdentity: args.inventory.sourceIdentity,
    domains: MATRIX_DOMAINS.map((domain) => ({
      ...decisionsByDomain.get(domain),
      operationInventory: args.inventory.operations.filter((op) =>
        decisionsByDomain.get(domain)?.capabilities.includes(op.type),
      ),
      gaps: decisionsByDomain.get(domain)!.gaps,
    })),
    nativeInventory: {
      operations: args.inventory.operations,
      elementTypes: args.inventory.elementTypes,
      elementProperties: args.inventory.elementProperties,
      fieldTypes: args.inventory.fieldTypes,
      featureNames: args.inventory.featureNames,
    },
    drift: { missingDecisions: missing, staleDecisions: stale },
    scopeNote:
      'Generated declarations describe source/schema shape only. They do not establish editor, persistence, export, playback, certification or round-trip behavior.',
  };
  return { json: report, markdown: renderEvidenceMatrixMarkdown(report) };
}

/** Index workspace names as example candidates without scanning media or generated evidence payloads. */
function listProjectWorkspaceCandidates(projectsRoot: string): string[] {
  const root = fs.realpathSync(projectsRoot);
  const workspaces = path.join(root, 'design-workspaces');
  try {
    fs.lstatSync(workspaces);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  assertCanonicalChildDirectorySync(root, workspaces, 'Design workspaces root');
  return fs
    .readdirSync(workspaces, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => `design-workspaces/${entry.name}/${entry.name}.workspace-candidate`);
}

function assertCanonicalChildDirectorySync(root: string, child: string, label: string): void {
  const rootReal = fs.realpathSync(root);
  const childAbsolute = path.resolve(child);
  const parentReal = fs.realpathSync(path.dirname(childAbsolute));
  const same = (a: string, b: string) =>
    process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  if (!same(parentReal, rootReal) || !same(fs.realpathSync(childAbsolute), childAbsolute))
    throw new Error(`${label} must be a real direct child of OGRAF_PROJECTS_ROOT.`);
}

function filesHave(files: string[], file: string): boolean {
  return files.includes(file.replaceAll('\\', '/'));
}

function guideCoversDomain(root: string, relativePath: string, domain: MatrixDomain): boolean {
  const absolute = path.resolve(root, relativePath);
  const content = fs.readFileSync(absolute, 'utf8');
  return (
    content.includes(`| \`${domain}\` |`) ||
    content.includes(`### ${domain}`) ||
    content.includes(`## ${domain}`)
  );
}

export function renderEvidenceMatrixMarkdown(report: any): string {
  const out = [
    '# OGraf Studio feature evidence matrix',
    '',
    `Studio ${report.sourceIdentity.studioVersion} · commit ${report.sourceIdentity.commit} · source digest ${report.sourceIdentity.sourceDigest}`,
    '',
    report.scopeNote,
    '',
    '## Family evidence',
    '',
  ];
  for (const family of report.domains) {
    out.push(
      `### ${family.domain}`,
      '',
      family.summary,
      '',
      `Operations in reviewed slice: ${family.operationInventory.map((op: any) => `\`${op.type}\``).join(', ') || 'none'}`,
      '',
      '| Stage | Status | Evidence / limit |',
      '| --- | --- | --- |',
    );
    for (const [name, evidence] of Object.entries(family.stages) as [string, StageEvidence][])
      out.push(
        `| ${name} | ${evidence.status} | ${evidence.note}${evidence.refs.length ? ` (${evidence.refs.map((r) => `\`${r.path}\``).join(', ')})` : ''}${(evidence.boundedExecutions ?? []).map((entry) => `; Bounded ${entry.status}: ${entry.capabilityIds.map((id) => `\`${id}\``).join(', ')} (\`${entry.executionRecord.path}\`); whole-family status unchanged`).join('')} |`,
      );
    out.push(
      '',
      'Coverage gaps:',
      ...(['guide', 'example', 'test'] as const).flatMap((kind) =>
        family.gaps[kind].map((gap: string) => `- ${kind}: ${gap}`),
      ),
      '',
    );
  }
  out.push(
    '## Native source inventory',
    '',
    `Element kinds: ${report.nativeInventory.elementTypes.join(', ')}`,
    '',
    `Field types: ${report.nativeInventory.fieldTypes.join(', ')}`,
    '',
    `Feature sections: ${report.nativeInventory.featureNames.join(', ')}`,
    '',
    `MCP operation declarations: ${report.nativeInventory.operations.length}`,
    '',
    '### Operations',
    '',
    '| Operation | Domain | Required inputs | Inputs |',
    '| --- | --- | --- | --- |',
  );
  for (const op of report.nativeInventory.operations)
    out.push(
      `| ${op.type} | ${op.domain ?? 'unassigned'} | ${(op.required ?? []).join(', ')} | ${(op.inputKeys ?? []).join(', ')} |`,
    );
  out.push('', '### Element properties', '');
  for (const [kind, fields] of Object.entries(report.nativeInventory.elementProperties) as [
    string,
    any[],
  ][])
    out.push(
      `- **${kind}:** ${fields.map((field) => `${field.name}${field.optional ? '?' : ''}: ${field.type ?? 'unknown'}`).join('; ')}`,
    );
  out.push(
    '',
    '## Drift and remaining holes',
    '',
    `Capabilities missing an overlay decision: ${report.drift.missingDecisions.join(', ') || 'none'}`,
    `Overlay decisions stale against source: ${report.drift.staleDecisions.join(', ') || 'none'}`,
    '',
    'Current-family guides, examples, and tests are reported independently above. A broad file-name match only indexes candidate evidence and must receive review before being treated as complete.',
    '',
  );
  return out.join('\n');
}

function listRepoFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(root, full).replaceAll('\\', '/'));
    }
  };
  walk(root);
  return out;
}
