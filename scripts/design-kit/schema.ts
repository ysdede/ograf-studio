import * as z from 'zod/v4';
import { authoringOperationSchema, easingSchema } from '../../packages/agent-tools/src/schemas';

import { DOMAIN_KEYS, usedDomains } from './coverage';
import { assetIntentSchema, fieldIntentSchema } from './intent-contracts';
import { assetIntentKindForPath } from './asset-kinds';
import { browserLayoutChecksSchema } from './browser-layout-audit';
import { runtimeCasesSchema } from './runtime-cases';
import { inferredMetricUnit } from './metric-units';

const decision = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('used'),
      plan: z.string().min(1),
      acceptance: z.array(z.string().min(1)).min(1),
    })
    .strict(),
  z.object({ status: z.literal('not-needed'), reason: z.string().min(1) }).strict(),
  z.object({ status: z.literal('blocked'), gap: z.string().min(1) }).strict(),
]);
const domainsSchema = z
  .object(
    Object.fromEntries(DOMAIN_KEYS.map((key) => [key, decision])) as Record<
      (typeof DOMAIN_KEYS)[number],
      typeof decision
    >,
  )
  .strict();

const frame = z.number().int().nonnegative();
const metric = z.string().min(1);
export const numericCheckSchema = z
  .object({
    id: z.string().min(1),
    layer: z.string().min(1),
    frames: z.array(frame).min(1).max(120),
    loopElapsedFrame: z.number().nonnegative().optional(),
    metric,
    unit: z.string().trim().min(1).optional(),
    operator: z.enum(['eq', 'lte', 'gte']),
    expected: z.union([
      z.number().finite(),
      z
        .object({
          layer: z.string().min(1),
          metric,
          unit: z.string().trim().min(1).optional(),
          offset: z.number().finite().default(0),
        })
        .strict(),
    ]),
    tolerance: z.number().finite().min(0).max(1).default(0.001),
  })
  .strict()
  .superRefine((check, context) => {
    const inferredUnit = inferredMetricUnit(check.metric);
    if (!inferredUnit && !check.unit)
      context.addIssue({
        code: 'custom',
        path: ['unit'],
        message: `Unknown metric unit for ${check.metric}; declare its native unit.`,
      });
    if (check.unit && inferredUnit && check.unit !== inferredUnit)
      context.addIssue({
        code: 'custom',
        path: ['unit'],
        message: `Metric ${check.metric} uses ${inferredUnit}, not ${check.unit}.`,
      });
    if (typeof check.expected !== 'number') {
      const rightUnit = inferredMetricUnit(check.expected.metric);
      if (!rightUnit && !check.expected.unit)
        context.addIssue({
          code: 'custom',
          path: ['expected', 'unit'],
          message: 'Unknown reference metric requires its native unit.',
        });
      if (rightUnit && check.expected.unit && rightUnit !== check.expected.unit)
        context.addIssue({
          code: 'custom',
          path: ['expected', 'unit'],
          message: 'Reference metric unit contradicts its native unit.',
        });
      if ((check.expected.unit ?? rightUnit) !== (check.unit ?? inferredUnit))
        context.addIssue({
          code: 'custom',
          path: ['expected', 'metric'],
          message: 'Relative numeric comparison requires equal native units.',
        });
    }
    const normalized =
      /opacity$/i.test(check.metric) ||
      /^motionPathProgress$|^transformOrigin[XY]$|^fill\.stops\[\d+\]\.offset$/.test(check.metric);
    if (normalized && check.tolerance > 0.01)
      context.addIssue({
        code: 'custom',
        path: ['tolerance'],
        message: 'Normalized metrics require tolerance <= 0.01.',
      });
  });

export const designPackageSchema = z
  .object({
    formatVersion: z.union([z.literal(2), z.literal(3)]),
    evidenceLedger: z
      .object({ schemaVersion: z.literal(1), path: z.string().min(1) })
      .strict()
      .optional(),
    stage: z.enum(['starter', 'example', 'production']),
    domains: domainsSchema,
    delivery: z
      .object({
        profile: z.enum(['realtime', 'non-realtime', 'dual']),
        renderer: z.string().min(1),
        operatorNotes: z.array(z.string().min(1)).min(1),
      })
      .strict(),
    target: z
      .object({ studioVersion: z.string(), sourceDigest: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict(),
    brief: z
      .object({
        name: z.string().min(1),
        intent: z.string().min(1),
        hierarchy: z.array(z.string()).min(1),
        references: z.array(z.string()),
        visualReview: z.array(z.string()).min(1),
        limitations: z.array(z.string()),
      })
      .strict(),
    canvas: z
      .object({
        width: z.number().positive(),
        height: z.number().positive(),
        frameRate: z.number().positive(),
        backgroundColor: z.string(),
        updateTransitionFrames: frame,
      })
      .strict(),
    lifecycle: z
      .object({
        steps: z.array(z.string().min(1)),
        transitions: z
          .array(z.object({ durationFrames: frame, easing: easingSchema }).strict())
          .min(1),
      })
      .strict(),
    fieldIntents: z.array(fieldIntentSchema).optional(),
    assets: z.array(
      z
        .object({
          key: z.string().regex(/^[a-zA-Z0-9_-]+$/),
          path: z.string().min(1),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          name: z.string().optional(),
          fontFamily: z.string().optional(),
          fontWeight: z.string().optional(),
          fontStyle: z.enum(['normal', 'italic', 'oblique']).optional(),
          packagePath: z.string().optional(),
          licenseName: z.string().optional(),
          licenseUrl: z.string().optional(),
          licenseText: z.string().optional(),
          intent: assetIntentSchema.optional(),
        })
        .strict(),
    ),
    batches: z
      .array(
        z
          .object({
            name: z.string().min(1),
            operations: z.array(authoringOperationSchema).min(1),
          })
          .strict(),
      )
      .min(1),
    dataCases: z
      .array(
        z
          .object({
            name: z.string().min(1),
            payload: z.record(z.string(), z.unknown()),
            expectedSchema: z.enum(['valid', 'invalid']),
            bindings: z
              .array(
                z
                  .object({
                    layer: z.string().min(1),
                    itemIndex: z.number().int().nonnegative().optional(),
                    domain: z.enum(['element', 'effects']).default('element'),
                    property: z.string().min(1),
                    expected: z.unknown(),
                  })
                  .strict(),
              )
              .optional(),
            collections: z
              .array(
                z
                  .object({ name: z.string().min(1), activeItems: z.number().int().nonnegative() })
                  .strict(),
              )
              .optional(),
          })
          .strict(),
      )
      .min(1),
    checks: z.array(numericCheckSchema).min(1),
    browserLayoutChecks: browserLayoutChecksSchema.optional(),
    runtimeCases: runtimeCasesSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.formatVersion === 3 && !value.evidenceLedger)
      context.addIssue({
        code: 'custom',
        path: ['evidenceLedger'],
        message: 'Version 3 requires its linked acceptance ledger.',
      });
    if (value.runtimeCases && value.delivery.profile === 'non-realtime')
      context.addIssue({
        code: 'custom',
        path: ['runtimeCases'],
        message: 'Declared realtime update cases require realtime or dual delivery.',
      });
    for (const domain of usedDomains(value))
      if (value.domains[domain].status === 'not-needed')
        context.addIssue({
          code: 'custom',
          path: ['domains', domain],
          message: `${domain} is used by native operations or envelope declarations; not-needed contradicts the design.`,
        });
    for (const [index, asset] of value.assets.entries()) {
      const expectedIntent = assetIntentKindForPath(asset.path);
      const font = expectedIntent === 'font';
      if (font)
        for (const key of ['fontFamily', 'fontWeight', 'fontStyle'] as const)
          if (!asset[key]?.trim())
            context.addIssue({
              code: 'custom',
              path: ['assets', index, key],
              message: 'Font registration requires family, weight and style.',
            });
      if (asset.intent && asset.intent.use.kind !== expectedIntent)
        context.addIssue({
          code: 'custom',
          path: ['assets', index, 'intent'],
          message: `Imported ${expectedIntent} resources require ${expectedIntent} use intent.`,
        });
      if (value.stage === 'production') {
        if (!asset.intent)
          context.addIssue({
            code: 'custom',
            path: ['assets', index, 'intent'],
            message:
              'Production resource requires purpose, provenance, use and missing-resource decisions.',
          });
        if (
          font &&
          (!asset.licenseName?.trim() || !(asset.licenseText?.trim() || asset.licenseUrl?.trim()))
        )
          context.addIssue({
            code: 'custom',
            path: ['assets', index, 'licenseName'],
            message: 'Production font requires license name and license text or URL.',
          });
      }
    }
    if (value.stage === 'production') {
      if (!value.fieldIntents)
        context.addIssue({
          code: 'custom',
          path: ['fieldIntents'],
          message:
            'Production requires fieldIntents, including an explicit empty list when there are no fields.',
        });
      const placeholder = /(?:^\s*(?:REPLACE|TODO|TBD)(?:\s*[:—-]|\s*$)|<fill[^>]*>)/i;
      const review = (item: unknown, at: (string | number)[]) => {
        // Operations have already passed the canonical MCP schema above. Its literal enum is
        // a deliberate native policy; the same word elsewhere remains a placeholder.
        const isNativeReplacePolicy =
          item === 'replace' &&
          at.length === 5 &&
          at[0] === 'batches' &&
          typeof at[1] === 'number' &&
          at[2] === 'operations' &&
          typeof at[3] === 'number' &&
          at[4] === 'updateInterruption' &&
          value.batches[at[1]]?.operations[at[3]]?.type === 'set_composition';
        if (typeof item === 'string' && placeholder.test(item) && !isNativeReplacePolicy)
          context.addIssue({
            code: 'custom',
            path: at,
            message:
              'Unfilled production placeholder; replace it with a deliberate design decision.',
          });
        else if (Array.isArray(item)) item.forEach((child, index) => review(child, [...at, index]));
        else if (item && typeof item === 'object')
          Object.entries(item).forEach(([key, child]) => review(child, [...at, key]));
      };
      review(value, []);
    }
    if (!value.dataCases.some((test) => test.expectedSchema === 'valid'))
      context.addIssue({
        code: 'custom',
        path: ['dataCases'],
        message: 'Include at least one expected-valid representative payload.',
      });
    if (value.lifecycle.transitions.length !== value.lifecycle.steps.length + 1)
      context.addIssue({
        code: 'custom',
        path: ['lifecycle'],
        message: 'N Steps require N+1 adjacent transitions (Start -> Steps -> End).',
      });
    for (const [index, check] of (value.browserLayoutChecks ?? []).entries())
      if (
        !value.dataCases.some(
          (test) => test.name === check.dataCase && test.expectedSchema === 'valid',
        )
      )
        context.addIssue({
          code: 'custom',
          path: ['browserLayoutChecks', index, 'dataCase'],
          message: `Browser layout check must reference an expected-valid data case: ${check.dataCase}.`,
        });
    for (const [label, items] of [
      ['check', value.checks.map((x) => x.id)],
      ['asset', value.assets.map((x) => x.key)],
      ['batch', value.batches.map((x) => x.name)],
      ['data case', value.dataCases.map((x) => x.name)],
      ['field intent', (value.fieldIntents ?? []).map((x) => x.schemaPath)],
    ] as const)
      if (new Set(items).size !== items.length)
        context.addIssue({ code: 'custom', message: `Duplicate ${label} identifier.` });
  });

export type DesignPackage = z.infer<typeof designPackageSchema>;

// MCP schemas intentionally strip some unknown keys. Reject silent author typos in this handoff format.
export function assertNoDiscardedKeys(raw: unknown, parsed: unknown, at = '$'): void {
  if (!raw || typeof raw !== 'object') return;
  if (Array.isArray(raw)) {
    raw.forEach((value, i) =>
      assertNoDiscardedKeys(value, (parsed as unknown[])?.[i], `${at}[${i}]`),
    );
    return;
  }
  for (const [key, value] of Object.entries(raw)) {
    if (!parsed || typeof parsed !== 'object' || !Object.prototype.hasOwnProperty.call(parsed, key))
      throw new Error(`Unsupported input key ${at}.${key}; refusing silent removal.`);
    assertNoDiscardedKeys(value, (parsed as Record<string, unknown>)[key], `${at}.${key}`);
  }
}

export function parseDesignPackage(raw: unknown): DesignPackage {
  if ((raw as any)?.formatVersion === 1)
    throw new Error(
      'Version 1 needs explicit migrate-v1 <input> <new-output>; review the resulting unapproved draft. No automatic retargeting.',
    );
  const parsed = designPackageSchema.parse(raw);
  assertNoDiscardedKeys(raw, parsed);
  return parsed;
}
