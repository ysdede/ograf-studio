import { describe, expect, it } from 'vitest';
import {
  auditRuntimeCase,
  runtimeCasesSchema,
  runDeclaredRuntimeCases,
  closeRuntimeProbePage,
} from './runtime-cases';
const raw = {
  version: 1,
  updates: [
    {
      name: 'score',
      patches: [{ scoreHome: { value: 69 } }],
      affectedLayers: ['score'],
      expect: [{ layer: 'score', text: '69' }],
    },
  ],
};
const layer = (name: string, text: string) => ({
  name,
  host: {
    styles: {
      opacity: '1',
      display: 'block',
      visibility: 'visible',
      backgroundColor: 'rgba(0, 0, 0, 0)',
    },
    bounds: { x: 0, y: 0, width: 100, height: 20 },
  },
  children: [{ text, styles: { opacity: '1', backgroundColor: 'rgb(23, 105, 170)' } }],
});
const before = { layers: [layer('score', '68'), layer('name', 'RIVERTON')] };
const after = { layers: [layer('score', '69'), layer('name', 'RIVERTON')] };
const row = () => runtimeCasesSchema.parse(raw).updates[0]!;
describe('declared runtime update contract', () => {
  it('accepts complete root patches and a bounded overlapping pair', () => {
    expect(runtimeCasesSchema.parse(raw).updates[0]!.timeoutMs).toBe(3000);
    expect(
      runtimeCasesSchema.safeParse({
        ...raw,
        updates: [
          {
            ...raw.updates[0],
            patches: [{ scoreHome: { value: 69 } }, { scoreHome: { value: 70 } }],
            gapMs: 30,
          },
        ],
      }).success,
    ).toBe(true);
  });
  it.each([
    { version: 2 },
    { updates: [] },
    { updates: [{ ...raw.updates[0], action: 'custom' }] },
    { updates: [{ ...raw.updates[0], patches: [{}] }] },
    { updates: [{ ...raw.updates[0], gapMs: 30 }] },
    { updates: [{ ...raw.updates[0], affectedLayers: ['score', 'score'] }] },
    { updates: [{ ...raw.updates[0], expect: [{ layer: 'score' }] }] },
    { updates: [{ ...raw.updates[0], expect: [{ layer: 'score', backgroundColor: '#1769aa' }] }] },
    { updates: [{ ...raw.updates[0], settleMs: 1001 }] },
  ])('rejects unsupported or contradictory declarations %j', (patch) => {
    expect(runtimeCasesSchema.safeParse({ ...raw, ...patch }).success).toBe(false);
  });
  it('passes exact unselected state with expected settled text', () => {
    const r = auditRuntimeCase(row(), before, after, [before, after]);
    expect(r.status).toBe('pass');
    expect(r.unchangedLayerCount).toBe(1);
  });
  it('fails a transient unselected opacity change even if settled text matches', () => {
    const transient = structuredClone(after);
    transient.layers[1]!.children[0]!.styles.opacity = '0.5';
    expect(auditRuntimeCase(row(), before, after, [transient, after]).status).toBe('fail');
  });
  it('fails wrong expected text instead of treating public status as acceptance', () => {
    const wrong = structuredClone(after);
    wrong.layers[0]!.children[0]!.text = '70';
    expect(auditRuntimeCase(row(), before, wrong, [wrong]).status).toBe('fail');
  });
  it('fails absent or dropped rendered evidence', () => {
    expect(auditRuntimeCase(row(), before, after, []).status).toBe('fail');
    expect(auditRuntimeCase(row(), before, after, [after], 1).status).toBe('fail');
  });
  it('rejects unknown names and changed mapping', () => {
    expect(() =>
      auditRuntimeCase({ ...row(), affectedLayers: ['unknown'] }, before, after, [after]),
    ).toThrow('Unknown runtime layer');
    expect(() =>
      auditRuntimeCase(row(), before, { layers: after.layers.slice(0, 1) }, [after]),
    ).toThrow('mapping changed');
  });
  it('checks host visibility and actual descendant paint independently', () => {
    const r = {
      ...row(),
      expect: [{ layer: 'score', visible: true, backgroundColor: 'rgb(23, 105, 170)' }],
    };
    expect(auditRuntimeCase(r, before, after, [after]).status).toBe('pass');
    const hidden = structuredClone(after);
    hidden.layers[0]!.host.styles.display = 'none';
    expect(auditRuntimeCase(r, before, hidden, [hidden]).status).toBe('fail');
  });
});

describe('runtime matrix preflight', () => {
  it('rejects a nested partial root before issuing any runtime action', async () => {
    let reads = 0;
    const page = {
      bringToFront: async () => {},
      evaluate: async () => {
        reads++;
        return ['score'];
      },
    };
    const cases = runtimeCasesSchema.parse({
      ...raw,
      updates: [{ ...raw.updates[0], patches: [{ game: { clock: '6:31' } }] }],
    });
    await expect(
      runDeclaredRuntimeCases(
        page,
        cases,
        { game: { clock: '6:32', period: '4TH' } },
        (data) => typeof (data.game as any).period === 'string',
      ),
    ).rejects.toThrow('merged root update fails');
    expect(reads).toBe(1);
  });
  it('rejects unknown data root typos before issuing any runtime action', async () => {
    const page = {
      bringToFront: async () => {},
      evaluate: async () => ['score'],
    };
    await expect(
      runDeclaredRuntimeCases(
        page,
        runtimeCasesSchema.parse(raw),
        { scoreAway: { value: 62 } },
        () => true,
      ),
    ).rejects.toThrow('unknown data root scoreHome');
  });
});

it('aborts remaining rows after a timed-out action instead of resetting or updating the same runtime', async () => {
  let calls = 0;
  const page = {
    bringToFront: async () => {},
    evaluate: async () => {
      calls++;
      return calls === 1
        ? ['score', 'name']
        : {
            before,
            after: before,
            observations: [before],
            dropped: 0,
            responses: [],
            error: 'Runtime case action timeout.',
          };
    },
  };
  const cases = runtimeCasesSchema.parse({
    ...raw,
    updates: [
      raw.updates[0],
      { ...raw.updates[0], name: 'next', patches: [{ scoreHome: { value: 70 } }] },
    ],
  });
  const result = await runDeclaredRuntimeCases(
    page,
    cases,
    { scoreHome: { value: 68 } },
    () => true,
  );
  expect(result.status).toBe('fail');
  expect(result.unsafeToContinue).toBe(true);
  expect(result.results).toHaveLength(1);
  expect(calls).toBe(2);
});

describe('runtime matrix page cleanup', () => {
  it('closes directly after timeout without entering the stalled runtime queue', async () => {
    let evaluated = false,
      closed = false;
    const page = {
      bringToFront: async () => {},
      evaluate: () => {
        evaluated = true;
        return new Promise(() => {});
      },
      close: async () => {
        closed = true;
      },
    };
    await closeRuntimeProbePage(page, true);
    expect(evaluated).toBe(false);
    expect(closed).toBe(true);
  });
  it('closes the page even when normal cleanup evaluation fails', async () => {
    let closed = false;
    const page = {
      bringToFront: async () => {},
      evaluate: async () => {
        throw new Error('disposed');
      },
      close: async () => {
        closed = true;
      },
    };
    await expect(closeRuntimeProbePage(page)).rejects.toThrow('disposed');
    expect(closed).toBe(true);
  });
});
import { readFileSync } from 'node:fs';
import { designPackageSchema } from './schema';
it('rejects realtime case declarations for non-realtime-only delivery', () => {
  const design = JSON.parse(readFileSync('design-kit/examples/lower-third.design.json', 'utf8'));
  design.runtimeCases = raw;
  design.delivery.profile = 'non-realtime';
  const parsed = designPackageSchema.safeParse(design);
  expect(parsed.success).toBe(false);
  if (!parsed.success)
    expect(
      parsed.error.issues.some(
        (i) => i.path[0] === 'runtimeCases' && i.message.includes('realtime or dual'),
      ),
    ).toBe(true);
});

it('fails when any observed runtime snapshot is hidden', () => {
  const transient = { ...structuredClone(after), visibilityState: 'hidden' };
  expect(auditRuntimeCase(row(), before, after, [transient]).status).toBe('fail');
});
