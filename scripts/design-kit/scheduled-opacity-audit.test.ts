import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditScheduledContentOpacity, scheduledOpacityLayerIds } from './scheduled-opacity-audit';
import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';

const metrics = (inlineOpacity: unknown, opacity: unknown) => ({
  layers: [{ id: 'text', name: 'score', content: { inlineOpacity, opacity } }],
});
describe('scheduled opacity browser cascade acceptance', () => {
  it('rejects the actual retained scorebug effects despite its historical bound-data PASS', () => {
    const report = JSON.parse(
      fs.readFileSync(
        path.resolve('fixtures/design-kit/scheduled-opacity/scorebug-midpoint.json'),
        'utf8',
      ),
    );
    expect(report.runtime.nonRealtime.boundDataAssertions.status).toBe('pass');
    const sample = report.runtime.nonRealtime.samples.find((sample: any) =>
      sample.path.includes('update-midpoint'),
    );
    const audit = auditScheduledContentOpacity(sample.metrics);
    expect(audit.status).toBe('fail');
    expect(audit.checks.filter((check) => check.status === 'fail')).toHaveLength(14);
    expect(audit.checks.every((check) => check.actual === 1 && check.expected === 0.111111)).toBe(
      true,
    );
  });
  it('accepts measured agreement including zero, one and decimal rounding', () => {
    for (const [inline, computed] of [
      ['0', '0'],
      ['1', '1'],
      ['0.1111111111111111', '0.111111'],
    ])
      expect(auditScheduledContentOpacity(metrics(inline, computed)).status).toBe('pass');
  });
  it('records actual, expected, signed delta, units and tolerance on mismatch', () => {
    expect(auditScheduledContentOpacity(metrics('0.25', '1')).checks[0]).toMatchObject({
      actual: 1,
      expected: 0.25,
      delta: 0.75,
      units: 'unitless',
      tolerance: 0.000001,
      status: 'fail',
    });
  });
  it('fails closed for absent layer measurements', () => {
    for (const value of [
      null,
      {},
      { layers: [] },
      { layers: [null] },
      { layers: [{}] },
      { layers: [{ id: 'x', content: 'bad' }] },
    ])
      expect(auditScheduledContentOpacity(value).status).toBe('not-measurable');
  });
  it('fails closed for missing, malformed or out-of-range opacity', () => {
    for (const value of [undefined, null, 0.25, 'NaN', 'Infinity', '-1', '2', '25%', 'calc(1)', ''])
      expect(auditScheduledContentOpacity(metrics('0.25', value)).status).toBe('not-measurable');
    expect(auditScheduledContentOpacity(metrics(undefined, '1')).status).toBe('not-measurable');
  });
  it('does not invent a scheduled requirement for an untouched inline style', () => {
    expect(auditScheduledContentOpacity(metrics('', '1'))).toMatchObject({
      status: 'not-applicable',
      checks: [],
    });
  });
  it('rejects absent scheduled assignments for expected targets, including partial coverage', () => {
    expect(auditScheduledContentOpacity(metrics('', '1'), ['text']).status).toBe('not-measurable');
    expect(auditScheduledContentOpacity(metrics('0.25', '0.25'), ['text', 'missing']).status).toBe(
      'not-measurable',
    );
    expect(auditScheduledContentOpacity(metrics('0.25', '0.25'), ['text']).status).toBe('pass');
  });
  it('derives applicable targets from actual root bindings and global scheduled duration', () => {
    const descriptor = {
      frameRate: 60,
      updateTransitionFrames: 9,
      layers: [
        {
          id: 'home',
          bindings: [
            { dataKey: 'score', targetProperty: 'content', sourcePath: ['home', 'score'] },
          ],
        },
        {
          id: 'away',
          binding: { dataKey: 'score', targetProperty: 'content', sourcePath: ['away', 'score'] },
        },
        { id: 'clock', bindings: [{ dataKey: 'game', targetProperty: 'content' }] },
      ],
    } as CompiledGraphicDescriptor;
    expect(scheduledOpacityLayerIds(descriptor, { score: { home: { score: 69 } } })).toEqual([
      'home',
      'away',
    ]);
    expect(scheduledOpacityLayerIds(descriptor, { diagnostic: true })).toEqual([]);
    expect(
      scheduledOpacityLayerIds({ ...descriptor, updateTransitionFrames: 0 }, { score: {} }),
    ).toEqual([]);
  });
});

it('accepts actual scientific notation emitted by the fresh native trial', () => {
  const report = JSON.parse(
    fs.readFileSync(
      path.resolve('fixtures/design-kit/scheduled-opacity/scientific-midpoint.json'),
      'utf8',
    ),
  );
  const sample = report.runtime.nonRealtime.samples.find((sample: any) =>
    sample.path.includes('update-midpoint'),
  );
  expect(
    sample.metrics.layers.some((layer: any) => layer.content?.inlineOpacity === '2.22045e-16'),
  ).toBe(true);
  const audit = auditScheduledContentOpacity(sample.metrics);
  expect(audit.status).toBe('pass');
  expect(
    audit.checks.some(
      (check) =>
        check.expectedRaw === '2.22045e-16' &&
        check.actualRaw === '2.22045e-16' &&
        check.delta === 0,
    ),
  ).toBe(true);
});
it('accepts CSS numeric exponent syntax while retaining mismatch and malformed rejection', () => {
  for (const value of ['2.22045e-16', '2.5E-1', '.25', '+0.25', '1.', '1e0'])
    expect(auditScheduledContentOpacity(metrics(value, value)).status).toBe('pass');
  expect(auditScheduledContentOpacity(metrics('2.5e-1', '1')).status).toBe('fail');
  for (const value of ['0x1', '1e', '1e+', '1e2', '-1e-4', '1e309', '1px', '25%', ''])
    expect(auditScheduledContentOpacity(metrics('0.25', value)).status).toBe('not-measurable');
});
