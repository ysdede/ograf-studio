import { numericMeasurementContext } from './metric-units';
import { acceptanceLedgerSchema } from './acceptance-ledger';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as z from 'zod/v4';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { RequestOptions } from '@modelcontextprotocol/sdk/shared/protocol.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createOGrafAuthoringHost } from '../../apps/mcp-server/src/index';
import { createOGrafMcpServer } from '../../apps/mcp-server/src/mcpServer';
import { compileDataSchema, compileDescriptor } from '../../packages/codegen/src/index';
import {
  collectVisualRuleStates,
  getEbuR95SafeAreas,
  polygonBounds,
  transformBoundsPolygon,
  type Composition,
} from '../../packages/scene-model/src/index';
import {
  resolveBoundElement,
  resolveBoundEffects,
} from '../../packages/ograf-runtime/src/renderElement';
import { createRuntimeVisualRuleEngine } from '../../packages/ograf-runtime/src/runtimeVisualRules';
import {
  expandRuntimeCollections,
  isRuntimeCollectionLayerActive,
} from '../../packages/ograf-runtime/src/runtimeCollections';
import { designPackageSchema, type DesignPackage } from './schema';
import {
  assertOperationCoverage,
  operationDomain,
  submissionIssues,
  assertCustomizedProduction,
} from './coverage';
import { fieldGuideMarkdown, generateFieldContracts } from './field-contracts';
import { sourceTypes, checkElementKeys, checkElementValues } from './source-types';
import { inspectFieldIntents } from './intent-contracts';
import { preflightRuntimeCases } from './runtime-cases';
import { verifyOfflineSchemaLock } from './standard-provenance';
import { inspectTextBoundaryCoverage } from './text-boundary-coverage';
import {
  generateEvidenceMatrix,
  inventoryFromGenerated,
  overlayFromDecisionFile,
} from './evidence-matrix';

import { loadCompiledFieldCoverage } from './compiled-field-coverage';
import { getProjectsRoot } from './project-root';

export const repo = path.resolve(import.meta.dirname, '../..');
export const kitDirectory = path.join(repo, 'design-kit');
const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
export const designDigest = (pack: DesignPackage) => sha(JSON.stringify(pack));

export async function sourceIdentity() {
  const standard = JSON.parse(
    await fs.readFile(path.join(repo, 'fixtures/ograf-schema/provenance.json'), 'utf8'),
  );
  const standardAudit = JSON.parse(
    await fs.readFile(path.join(repo, 'fixtures/ograf-schema/comparison-evidence.json'), 'utf8'),
  );
  const standardCheck = verifyOfflineSchemaLock(
    path.join(repo, 'fixtures/ograf-schema'),
    standard,
    'graphics-schema.json',
    standardAudit,
  );
  if (!standardCheck.valid)
    throw new Error(
      'Vendored official schema provenance is stale: ' + standardCheck.errors.join('; '),
    );
  const roots = [
    'packages/scene-model/src',
    'packages/agent-tools/src',
    'packages/authoring-core/src',
    'packages/codegen/src',
    'packages/ograf-runtime/src',
    'packages/ograf-types/src',
    'packages/validation/src',
    'packages/ui-kit/src',
    'apps/mcp-server/src',
    'apps/editor/src',
    'scripts/design-kit',
    'skills/ograf-authoring',
    'fixtures/ograf-schema',
  ];
  const files: string[] = [];
  async function visit(directory: string) {
    for (const entry of await fs.readdir(path.join(repo, directory), { withFileTypes: true })) {
      const relative = `${directory}/${entry.name}`;
      if (entry.isDirectory()) await visit(relative);
      else if (
        /\.(tsx?|css|json|md)$/.test(entry.name) &&
        !/\.(?:test|node-test)\./.test(entry.name)
      )
        files.push(relative);
    }
  }
  for (const root of roots) await visit(root);
  files.push(
    'package.json',
    'package-lock.json',
    'design-kit/evidence-decisions.json',
    'design-kit/compiled-field-baseline.json',
    'design-kit/compiled-field-decisions.json',
  );
  for (const directory of ['apps', 'packages'])
    for (const entry of await fs.readdir(path.join(repo, directory), { withFileTypes: true })) {
      const file = `${directory}/${entry.name}/package.json`;
      if (
        entry.isDirectory() &&
        (await fs.stat(path.join(repo, file)).then(
          () => true,
          () => false,
        ))
      )
        files.push(file);
    }
  const sources = await Promise.all(
    files
      .sort()
      .map(async (file) => ({ file, sha256: sha(await fs.readFile(path.join(repo, file))) })),
  );
  const pkg = JSON.parse(await fs.readFile(path.join(repo, 'package.json'), 'utf8'));
  // Source archives have no Git metadata; content hashes remain the compatibility authority.
  const hasGitMetadata = await fs.stat(path.join(repo, '.git')).then(
    () => true,
    () => false,
  );
  const commit = hasGitMetadata
    ? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
    : null;
  return {
    studioVersion: pkg.version,
    officialSchema: {
      sourceRepo: standard.sourceRepo,
      comparisonCommit: standard.sourceCommit,
      accessedOn: standard.accessedOn,
      canonicalClosureSha256: standard.canonicalClosureSha256,
      offlineVerified: true,
      historicalImportCommit: null,
    },
    repositoryPath: repo,
    generatedAt: new Date().toISOString(),
    commit,
    provenance: hasGitMetadata ? 'git-worktree' : 'source-directory',
    sourceDigest: sha(JSON.stringify(sources)),
    sources,
  };
}

export async function connection(url?: string, requestOptions?: RequestOptions) {
  const client = new Client({ name: 'ograf-design-kit', version: '1.0.0' });
  if (url) {
    const parsed = new URL(url);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))
      throw new Error('Only a local Studio MCP endpoint is supported.');
    try {
      await client.connect(new StreamableHTTPClientTransport(parsed), requestOptions);
    } catch (error) {
      await client.close().catch(() => undefined);
      throw error;
    }
    return { client, close: () => client.close() };
  }
  // Use the actual MCP registry and selector normalization, without starting a network listener.
  const host = createOGrafAuthoringHost({ workspaceRoot: await getProjectsRoot(repo) });
  const server = createOGrafMcpServer(host.workspace, host.bridge);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(a), server.connect(b)]);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

export async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
  requestOptions?: RequestOptions,
): Promise<any> {
  const result = await client.callTool(
    { name: `ograf_${name}`, arguments: args },
    undefined,
    requestOptions,
  );
  const message = (result.content as any[])?.find((x) => x.type === 'text')?.text ?? '{}';
  let content = result.structuredContent;
  if (!content) {
    try {
      content = JSON.parse(message);
    } catch {
      content = { message };
    }
  }
  if (result.isError) throw new Error(`${name}: ${JSON.stringify(content)}`);
  return content;
}

export async function generateContract() {
  const baseline = JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'compiled-field-baseline.json'), 'utf8'),
  );
  const decisions = JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'compiled-field-decisions.json'), 'utf8'),
  );
  const compiledFields = loadCompiledFieldCoverage(repo, baseline, decisions);
  const drift = compiledFields.report.errors.filter((error) =>
    /^(new source declaration|removed source declaration|changed source declaration|removed source field|changed source signature|duplicate current source declaration|duplicate current source field|duplicate baseline source declaration|duplicate baseline source field):/.test(
      error,
    ),
  );
  if (compiledFields.report.newFields.length || drift.length)
    throw new Error(
      'Compiled descriptor drift requires explicit review before snapshot: ' +
        [...drift, ...compiledFields.report.newFields].join('; '),
    );
  const identity = await sourceIdentity();
  const projectsRoot = await getProjectsRoot(repo);
  const conn = await connection();
  try {
    const capabilities = await call(conn.client, 'get_capabilities', {
      sections: ['elements', 'easing', 'semantics', 'designSystem', 'loops', 'bindings'],
    });
    const tools = (await conn.client.listTools()).tools;
    const schema = z.toJSONSchema(designPackageSchema, { io: 'input', unrepresentable: 'any' });
    const operationVariants = (schema as any).properties.batches.items.properties.operations.items
      .oneOf;
    const operations = operationVariants
      .flatMap((variant: any) => {
        const kind = variant.properties.type;
        return (kind.enum ?? [kind.const]).map((type: string) => ({
          type,
          domain: operationDomain(type),
          required: variant.required,
          inputKeys: Object.keys(variant.properties),
        }));
      })
      .sort((a: any, b: any) => a.type.localeCompare(b.type));
    const fieldTypes = operationVariants.find(
      (x: any) => x.properties.type.const === 'add_data_field',
    )?.properties.fieldType.enum;
    assertOperationCoverage(operations.map((operation: any) => operation.type));
    const nativeTypes = await sourceTypes(repo);
    const fields = generateFieldContracts(schema, nativeTypes, identity.sourceDigest);
    const featureIndex = {
      contractVersion: 2,
      studioVersion: identity.studioVersion,
      sourceDigest: identity.sourceDigest,
      toolNames: tools.map((tool) => tool.name),
      elementTypes: capabilities.elementTypes,
      fieldTypes,
      operations,
      scope:
        'Source/MCP schema inventory, not runtime or visual certification. See the separate evidence gates.',
    };
    const evidenceDecisions = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'evidence-decisions.json'), 'utf8'),
    );
    const matrix = generateEvidenceMatrix({
      root: repo,
      projectsRoot,
      inventory: inventoryFromGenerated(featureIndex, capabilities, nativeTypes, identity),
      overlay: overlayFromDecisionFile(evidenceDecisions),
      // No evidence is promoted from self-authored records. Reviewed execution is a separate gate.
    });
    const outputs = {
      'source-lock.json': identity,
      'capabilities.json': capabilities,
      'feature-index.json': featureIndex,
      'mcp-contracts.json': { server: conn.client.getServerVersion(), tools },
      'design-package.schema.json': schema,
      'acceptance-ledger.schema.json': z.toJSONSchema(acceptanceLedgerSchema, {
        io: 'input',
        unrepresentable: 'any',
      }),
      'source-types.json': nativeTypes,
      'compiled-field-coverage.json': {
        sourceDigest: identity.sourceDigest,
        status: compiledFields.report.errors.length ? 'REVIEW_REQUIRED' : 'SOURCE_REVIEWED',
        inventory: compiledFields.current,
        review: compiledFields.report,
        scope:
          'Source/guide/test references only; pending fields remain open and execution is a separate gate.',
      },
      'field-contracts.json': fields,
      'evidence-matrix.json': matrix.json,
    };
    await fs.mkdir(path.join(kitDirectory, 'generated'), { recursive: true });
    for (const [file, data] of Object.entries(outputs))
      await fs.writeFile(
        path.join(kitDirectory, 'generated', file),
        JSON.stringify(data, null, 2) + '\n',
      );
    await fs.writeFile(
      path.join(kitDirectory, 'generated/FIELD_GUIDE.md'),
      fieldGuideMarkdown(fields),
    );
    await fs.writeFile(path.join(kitDirectory, 'generated/EVIDENCE_MATRIX.md'), matrix.markdown);
    return {
      studioVersion: identity.studioVersion,
      sourceDigest: identity.sourceDigest,
      tools: tools.length,
      files: [...Object.keys(outputs), 'FIELD_GUIDE.md', 'EVIDENCE_MATRIX.md'],
      evidence: {
        domains: matrix.json.domains.length,
        unreviewedOperations: matrix.json.drift.missingDecisions.length,
      },
    };
  } finally {
    await conn.close();
  }
}

export async function checkTarget(pack: DesignPackage) {
  const identity = await sourceIdentity();
  if (
    pack.target.studioVersion !== identity.studioVersion ||
    pack.target.sourceDigest !== identity.sourceDigest
  )
    throw new Error(
      'Design target differs from current source. Regenerate the contract, review changes, then explicitly update package target; no automatic retargeting.',
    );
}

function substitute(value: unknown, references: Map<string, string>): any {
  // Any `$prefix:value` string is a design reference and must resolve. Matching on shape rather
  // than on a fixed prefix list means a typo or an unsupported prefix fails loudly here instead of
  // being sent to the MCP as a literal string.
  if (typeof value === 'string' && /^\$[a-z][a-z-]*:/.test(value)) {
    const replacement = references.get(value);
    if (!replacement) throw new Error(`Unresolved design reference: ${value}`);
    return replacement;
  }
  if (Array.isArray(value)) return value.map((x) => substitute(x, references));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, substitute(child, references)]),
    );
  return value;
}

export async function buildPackage(
  client: Client,
  pack: DesignPackage,
  sessionId = `design-kit-${randomUUID()}`,
) {
  if (sessionId === 'editor')
    throw new Error('The design-kit builder uses a new named session; editor is excluded.');
  await checkTarget(pack);
  if (pack.stage === 'production') {
    const examples = await Promise.all(
      [
        'lower-third',
        'multi-step-loop',
        'data-collection',
        'development-features',
        'upstream-effects',
      ].map(async (name) =>
        JSON.parse(
          await fs.readFile(path.join(kitDirectory, 'examples', `${name}.design.json`), 'utf8'),
        ),
      ),
    );
    assertCustomizedProduction(pack, examples);
  }
  const projectsRoot = await getProjectsRoot(repo);
  const projectsRootReal = await fs.realpath(projectsRoot);
  const assetPaths = new Map<string, string>();
  for (const asset of pack.assets) {
    if (
      /\.(ttf|otf|woff2?)$/i.test(asset.path) &&
      (!asset.fontFamily || !asset.fontWeight || !asset.fontStyle)
    )
      throw new Error(`Font asset ${asset.key} requires family, weight and style metadata.`);
    const absolute = await fs.realpath(path.resolve(projectsRootReal, asset.path));
    const relative = path.relative(projectsRootReal, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative))
      throw new Error(`Asset outside workspace: ${asset.path}`);
    if (sha(await fs.readFile(absolute)) !== asset.sha256)
      throw new Error(`Asset checksum mismatch: ${asset.key}`);
    assetPaths.set(asset.key, relative);
  }
  let result = await call(client, 'create_project', { sessionId, name: pack.brief.name });
  let revision = result.revision;
  const initialStep = result.project.compositions[0].keyframes.find((x: any) => x.role === 'step');
  const operationWarnings: string[] = [];
  async function apply(operations: unknown[]) {
    // Dry-run checks the exact canonical batch; only commit to the isolated/new session after it passes.
    const preview = await call(client, 'apply_operations', {
      sessionId,
      expectedRevision: revision,
      operations,
      mode: 'dry-run',
    });
    if (preview.validation?.valid !== true)
      throw new Error(
        'dry-run failed native validation before apply: ' +
          (preview.validation?.errors?.join('; ') || 'missing successful validation result'),
      );
    const applied = await call(client, 'apply_operations', {
      sessionId,
      expectedRevision: revision,
      operations,
      mode: 'apply',
    });
    revision = applied.revision;
    operationWarnings.push(...(applied.summary?.warnings ?? []));
  }
  await apply([
    { type: 'set_composition', ...pack.canvas },
    ...(pack.lifecycle.steps.length === 0
      ? [{ type: 'remove_lifecycle_step', keyframeId: initialStep.id }]
      : pack.lifecycle.steps.slice(1).map((name) => ({ type: 'add_lifecycle_step', name }))),
  ]);
  result = await call(client, 'get_project', { sessionId, include: ['transitions'] });
  const composition = result.project.compositions[0];
  await apply([
    ...composition.keyframes
      .filter((x: any) => x.role === 'step')
      .map((key: any, i: number) => ({
        type: 'rename_lifecycle_keyframe',
        keyframeId: key.id,
        name: pack.lifecycle.steps[i],
      })),
    ...composition.transitions.map((transition: any, i: number) => ({
      type: 'set_transition',
      transitionId: transition.id,
      ...pack.lifecycle.transitions[i],
    })),
  ]);
  const references = new Map<string, string>();
  const { elementKeys } = await sourceTypes(repo);
  for (const asset of pack.assets) {
    const { key, sha256: _hash, path: _path, intent: _intent, ...metadata } = asset;
    const imported = await call(client, 'import_asset', {
      sessionId,
      expectedRevision: revision,
      path: assetPaths.get(key),
      ...metadata,
    });
    revision = imported.revision;
    const reference =
      imported.source ??
      imported.src ??
      imported.assetRef ??
      `asset:${imported.assetId ?? imported.asset?.id ?? imported.assets?.[0]?.id}`;
    if (reference.includes('undefined'))
      throw new Error(`Asset ${key} import returned no reference.`);
    references.set(`$asset:${key}`, reference);
  }
  for (const batch of pack.batches) {
    const current = (await call(client, 'get_project', { sessionId })).project.compositions[0];
    for (const name of references.keys()) if (!name.startsWith('$asset:')) references.delete(name);
    // Resolve names to the current session's real IDs at each batch boundary.
    for (const [prefix, entries, nameKey] of [
      ['layer', current.layers, 'name'],
      ['field', current.dataFields, 'key'],
      ['pattern', current.patterns, 'name'],
      ['component', current.components, 'name'],
      ['timeline', current.layout.timelineFolders, 'name'],
      ['collection', current.runtimeCollections, 'name'],
      ['cue', current.mediaCues ?? [], 'name'],
      ['token', current.designSystem.tokens, 'key'],
    ] as const) {
      const names = new Map<string, number>();
      for (const entry of entries) names.set(entry[nameKey], (names.get(entry[nameKey]) ?? 0) + 1);
      for (const entry of entries) {
        const key = `$${prefix}:${entry[nameKey]}`;
        references.delete(key);
        if (names.get(entry[nameKey]) === 1) references.set(key, entry.id);
        if (prefix === 'layer' && entry.groupId && names.get(entry[nameKey]) === 1)
          references.set(`$group:${entry.name}`, entry.groupId);
      }
    }
    current.keyframes
      .filter((x: any) => x.role === 'step')
      .forEach((x: any, i: number) => references.set(`$step:${i}`, x.id));
    // Anchors and uniquely named keyframes. Steps alone cannot express a hold: Start and End sit at
    // fixed frames, so the composition length and the final OUT window are decided by End. Without
    // these aliases a package could not move End, and a multi-step design with a real hold could
    // not be authored declaratively at all. Every alias carries a colon so `substitute` matches it.
    const keyframeNames = new Map<string, number>();
    for (const keyframe of current.keyframes)
      keyframeNames.set(keyframe.name, (keyframeNames.get(keyframe.name) ?? 0) + 1);
    for (const keyframe of current.keyframes) {
      if (keyframe.role === 'start') references.set('$anchor:start', keyframe.id);
      if (keyframe.role === 'end') references.set('$anchor:end', keyframe.id);
      if (keyframeNames.get(keyframe.name) === 1)
        references.set(`$keyframe:${keyframe.name}`, keyframe.id);
    }
    current.transitions.forEach((x: any, i: number) => references.set(`$transition:${i}`, x.id));
    const resolvedOperations = substitute(batch.operations, references);
    checkElementValues(repo, checkElementKeys(resolvedOperations, current, elementKeys));
    await apply(resolvedOperations);
  }
  const snapshot = await call(client, 'get_project', { sessionId });
  for (const composition of snapshot.project.compositions) {
    const elementOperations = composition.layers.map((layer: any) => ({
      type: 'add_layer',
      kind: layer.element.type,
      name: layer.name,
      element: layer.element,
    }));
    checkElementValues(repo, checkElementKeys(elementOperations, { layers: [] }, elementKeys));
  }
  return {
    sessionId,
    revision,
    project: snapshot.project,
    validation: snapshot.validation,
    operationWarnings,
    references,
  };
}

export function metricValue(layer: any, sample: any, metric: string): number {
  const bounds = sample.bounds;
  let value: unknown;
  if (metric.startsWith('aabb.')) {
    const pose = {
      ...bounds,
      rotation: sample.properties.rotation,
      opacity: sample.properties.opacity,
      transformOriginX: sample.properties.transformOriginX,
      transformOriginY: sample.properties.transformOriginY,
    };
    const rotated = polygonBounds(transformBoundsPolygon(pose), pose);
    const values = rotated
      ? {
          ...rotated,
          right: rotated.x + rotated.width,
          bottom: rotated.y + rotated.height,
          centerX: rotated.x + rotated.width / 2,
          centerY: rotated.y + rotated.height / 2,
        }
      : {};
    value = (values as any)[metric.slice(5)];
  } else if (metric === 'centerX') value = bounds.x + bounds.width / 2;
  else if (metric === 'centerY') value = bounds.y + bounds.height / 2;
  else if (metric.startsWith('element.')) value = layer.element[metric.slice(8)];
  else value = bounds[metric] ?? sample.properties[metric];
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new Error(`Unknown/non-numeric metric ${layer.name}.${metric}`);
  return value;
}

export async function inspectPackage(
  client: Client,
  pack: DesignPackage,
  built: Awaited<ReturnType<typeof buildPackage>>,
) {
  const comp: Composition = built.project.compositions.find(
    (x: Composition) => x.id === built.project.mainCompositionId,
  );
  const declarationErrors: string[] = [];
  for (const [key, value] of Object.entries(pack.canvas))
    if ((comp as any)[key] !== value)
      declarationErrors.push(
        `Canvas ${key} was declared ${JSON.stringify(value)} but native result is ${JSON.stringify((comp as any)[key])}.`,
      );
  if (
    JSON.stringify(comp.keyframes.filter((x) => x.role === 'step').map((x) => x.name)) !==
    JSON.stringify(pack.lifecycle.steps)
  )
    declarationErrors.push('Final native Steps differ from the lifecycle declaration.');
  if (
    JSON.stringify(
      comp.transitions.map((x) => ({ durationFrames: x.durationFrames, easing: x.easing })),
    ) !== JSON.stringify(pack.lifecycle.transitions)
  )
    declarationErrors.push(
      'Final native transition timing differs from the lifecycle declaration.',
    );
  const resolve = (name: string) => {
    const found = comp.layers.filter((x) => x.name === name || x.id === name);
    if (found.length !== 1)
      throw new Error(`Expected one layer named/id ${name}; found ${found.length}.`);
    return found[0]!;
  };
  const checks: any[] = [];
  for (const check of pack.checks) {
    const left = resolve(check.layer);
    const right = typeof check.expected === 'number' ? null : resolve(check.expected.layer);
    const metrics = [
      check.metric,
      ...(typeof check.expected === 'number' ? [] : [check.expected.metric]),
    ];
    const properties = [
      ...new Set([
        ...metrics.filter(
          (x) =>
            !['x', 'y', 'width', 'height', 'right', 'bottom', 'centerX', 'centerY'].includes(x) &&
            !x.startsWith('element.') &&
            !x.startsWith('aabb.'),
        ),
        ...(metrics.some((x) => x.startsWith('aabb.'))
          ? ['rotation', 'opacity', 'transformOriginX', 'transformOriginY']
          : []),
      ]),
    ];
    const samples = await call(client, 'sample_tracks', {
      sessionId: built.sessionId,
      frames: check.frames,
      layerIds: [...new Set([left.id, ...(right ? [right.id] : [])])],
      ...(properties.length ? { properties } : {}),
      ...(check.loopElapsedFrame !== undefined ? { loopElapsedFrame: check.loopElapsedFrame } : {}),
    });
    for (const sample of samples.frames) {
      const actual = metricValue(
        left,
        sample.layers.find((x: any) => x.layerId === left.id),
        check.metric,
      );
      const expected =
        typeof check.expected === 'number'
          ? check.expected
          : metricValue(
              right,
              sample.layers.find((x: any) => x.layerId === right!.id),
              check.expected.metric,
            ) + check.expected.offset;
      const delta = actual - expected;
      const pass =
        check.operator === 'eq'
          ? Math.abs(delta) <= check.tolerance
          : check.operator === 'lte'
            ? delta <= check.tolerance
            : delta >= -check.tolerance;
      checks.push({
        id: check.id,
        frame: sample.frame,
        layer: left.name,
        metric: check.metric,
        expectedContext:
          typeof check.expected === 'number'
            ? {
                kind: 'literal',
                unit:
                  check.unit ??
                  numericMeasurementContext(check.metric, check.unit, comp.frameRate, sample.frame)
                    .unit,
              }
            : {
                layer: right!.name,
                metric: check.expected.metric,
                offset: check.expected.offset,
                ...numericMeasurementContext(
                  check.expected.metric,
                  check.expected.unit,
                  comp.frameRate,
                  sample.frame,
                  check.loopElapsedFrame,
                ),
              },
        ...numericMeasurementContext(
          check.metric,
          check.unit,
          comp.frameRate,
          sample.frame,
          check.loopElapsedFrame,
        ),
        actual,
        expected,
        delta,
        tolerance: check.tolerance,
        operator: check.operator,
        pass,
      });
    }
  }
  const dataSchema = compileDataSchema(comp);
  const fieldIntentReview = inspectFieldIntents(
    comp,
    pack.fieldIntents,
    pack.dataCases,
    pack.stage === 'production',
  );
  declarationErrors.push(...fieldIntentReview.errors);
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const validateData = ajv.compile(dataSchema);
  const defaults = Object.fromEntries(
    comp.dataFields.map((field) => [field.key, field.defaultValue]),
  );
  const defaultsValid = validateData(defaults);
  const defaultsErrors = structuredClone(validateData.errors);
  let runtimeCasePlan: Record<string, unknown> = { status: 'not-declared' };
  if (pack.runtimeCases) {
    try {
      preflightRuntimeCases(
        pack.runtimeCases,
        defaults,
        comp.layers.map((layer) => layer.name),
        (data) => validateData(data) === true,
      );
      runtimeCasePlan = {
        status: 'schema-and-layer-plan-valid-runtime-not-executed',
        cases: pack.runtimeCases.updates.length,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      declarationErrors.push(message);
      runtimeCasePlan = { status: 'fail', error: message };
    }
  }

  const descriptor = compileDescriptor(comp);
  const expanded = expandRuntimeCollections(descriptor);
  const dataCases = pack.dataCases.map((test) => {
    const payload = substitute(test.payload, built.references);
    const valid = Boolean(validateData(payload));
    const ruleStates = collectVisualRuleStates(
      createRuntimeVisualRuleEngine(expanded.layers),
      payload,
    );
    const bindings = (test.bindings ?? []).map((check) => {
      const nativeLayer = resolve(check.layer);
      const collection = descriptor.collections?.find((x) =>
        x.prototypeLayers.some((p) => p.id === nativeLayer.id),
      );
      if (collection && check.itemIndex === undefined)
        throw new Error(`Collection binding assertion ${check.layer} requires itemIndex.`);
      if (!collection && check.itemIndex !== undefined)
        throw new Error(`Ordinary layer ${check.layer} does not accept itemIndex.`);
      const compiledLayer = collection
        ? expanded.layers.find(
            (x) => x.id === `${collection.id}::${check.itemIndex}::${nativeLayer.id}`,
          )
        : descriptor.layers.find((x) => x.id === nativeLayer.id);
      if (!compiledLayer || !isRuntimeCollectionLayerActive(compiledLayer, payload))
        throw new Error(
          `Binding assertion ${check.layer} references an absent/inactive runtime layer.`,
        );
      // Resolve all static data-state rules together so cross-layer/collection targets agree.
      const state = ruleStates.get(compiledLayer.id) ?? null;
      const resolved =
        check.domain === 'effects'
          ? resolveBoundEffects(compiledLayer, payload, compiledLayer.effects, state)
          : resolveBoundElement(compiledLayer, payload, state);
      const actual = check.property
        .split('.')
        .reduce((value: any, key) => value?.[key], resolved as any);
      if (actual === undefined)
        throw new Error(`Unknown resolved element property ${check.layer}.${check.property}`);
      const expected = substitute(check.expected, built.references);
      return {
        ...check,
        actual,
        expected,
        pass: JSON.stringify(actual) === JSON.stringify(expected),
      };
    });
    const collections = (test.collections ?? []).map((check) => {
      const found = descriptor.collections?.filter((x) => x.name === check.name) ?? [];
      if (found.length !== 1) throw new Error(`Expected one collection named ${check.name}.`);
      const collection = found[0]!;
      const active = expanded.layers.filter(
        (x) =>
          x.collectionItem?.collectionId === collection.id &&
          isRuntimeCollectionLayerActive(x, payload),
      );
      const actual = new Set(active.map((x) => x.collectionItem!.slot)).size;
      return {
        name: check.name,
        actual,
        expected: check.activeItems,
        allocatedLayers: expanded.layers.filter(
          (x) => x.collectionItem?.collectionId === collection.id,
        ).length,
        pass: actual === check.activeItems,
      };
    });
    return {
      name: test.name,
      schemaValid: valid,
      expected: test.expectedSchema,
      pass:
        valid === (test.expectedSchema === 'valid') &&
        bindings.every((x) => x.pass) &&
        collections.every((x) => x.pass),
      errors: structuredClone(validateData.errors),
      bindings,
      collections,
    };
  });
  const boundaryCases = pack.dataCases.map((test) => {
    const payload = substitute(test.payload, built.references);
    return {
      name: test.name,
      payload,
      schemaValid: Boolean(validateData(payload)),
    };
  });
  const textBoundaryCoverage = inspectTextBoundaryCoverage(comp, dataSchema, boundaryCases);
  const productionBoundaryIssues = pack.stage === 'production' ? textBoundaryCoverage.issues : [];
  const qa = await call(client, 'review_design', { sessionId: built.sessionId, stressText: true });
  return {
    status:
      built.validation.valid &&
      declarationErrors.length === 0 &&
      defaultsValid &&
      checks.every((x) => x.pass) &&
      dataCases.every((x) => x.pass)
        ? 'NUMERIC_AND_SCHEMA_PASS'
        : 'FAIL',
    contract: {
      formatVersion: pack.formatVersion,
      stage: pack.stage,
      domains: pack.domains,
      delivery: pack.delivery,
      submissionIssues: [...submissionIssues(pack), ...productionBoundaryIssues],
      productionAccepted: false,
      scope:
        'Numeric/data PASS does not establish production submission completeness or acceptance of the remaining four evidence gates.',
    },
    source: pack.target,
    designDigest: designDigest(pack),
    sessionId: built.sessionId,
    revision: built.revision,
    validation: built.validation,
    declarationErrors,
    operationWarnings: built.operationWarnings,
    geometryConvention:
      'Logical composition pixels. Plain bounds are unrotated authored boxes; aabb.* uses the rotated box polygon, excludes paint/effects/mask extents. Element metrics are authored values, not fitted browser glyph metrics.',
    canvas: {
      width: comp.width,
      height: comp.height,
      frameRate: comp.frameRate,
      safeAreas: getEbuR95SafeAreas(comp),
    },
    lifecycle: {
      steps: comp.keyframes.map((x) => ({ name: x.name, role: x.role })),
      transitionFrames: comp.transitions.map((x) => x.durationFrames),
    },
    layers: comp.layers.map((x) => ({
      name: x.name,
      type: x.element.type,
      id: x.id,
      bindings: x.bindings,
    })),
    compiled: {
      layers: descriptor.layers.length,
      keyframes: descriptor.keyframes.length,
      transitions: descriptor.transitions.length,
    },
    defaults: { valid: defaultsValid, errors: defaultsErrors },
    dataSchema,
    textBoundaryCoverage: {
      ...textBoundaryCoverage,
      productionIssues: productionBoundaryIssues,
      scope:
        'Compiled-schema maximum data-boundary coverage only; this report does not establish font fit, browser measurement, raster output, or visual acceptance.',
    },
    fieldIntentReview,
    runtimeCasePlan,
    dataCases,
    checks,
    advisoryDesignReview: qa,
    evidence: {
      numeric: checks.every((x) => x.pass) ? 'pass' : 'fail',
      data: defaultsValid && dataCases.every((x) => x.pass) ? 'pass' : 'fail',
      browser: 'pending',
      runtime: 'pending',
      visual: 'pending',
      certification: 'pending',
      scope:
        'Authored numeric samples and static full-payload data-state rules only; no event replay or shader/media pixels.',
    },
    remainingGates: [
      'Actual font loading and browser text fit',
      'Data update locality and realtime/non-realtime playback',
      'Visual art-direction review',
      'Exact artifact certification through MCP save/export',
    ],
    visualReview: pack.brief.visualReview,
    declaredLimitations: pack.brief.limitations,
  };
}
