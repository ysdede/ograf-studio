import { describe, expect, it } from 'vitest';
import {
  assertTransparentEndpointFrames,
  auditTransparentRuntimePngs,
  parseTransparentPhases,
} from './transparent-runtime-audit';
const alpha = {
  width: 2,
  height: 2,
  totalPixelCount: 4,
  transparentPixelCount: 4,
  opaquePixelCount: 0,
  partialPixelCount: 0,
};
const samples = () => [
  { mode: 'non-realtime', label: 'IN-start', path: 'start.png', pngAlpha: { ...alpha } },
  { mode: 'non-realtime', label: 'OUT-end', path: 'end.png', pngAlpha: { ...alpha } },
  { mode: 'realtime', label: 'exit-settled', path: 'exit.png', pngAlpha: { ...alpha } },
];
const audit = (values = samples(), extra = {}) =>
  auditTransparentRuntimePngs({
    phases: ['start', 'end'],
    width: 2,
    height: 2,
    samples: values,
    ...extra,
  });
describe('explicit whole-output transparency acceptance', () => {
  it('passes exact all-zero-alpha decoded endpoints and names the observed realtime scope', () => {
    const report = audit();
    expect(report.status).toBe('pass');
    expect(report.checks).toHaveLength(3);
    expect(report.scope).toContain('not exact exit timing');
    expect(audit(samples(), { phases: ['start'] }).checks).toHaveLength(1);
    expect(audit(samples(), { phases: ['end'] }).checks).toHaveLength(2);
  });
  it('fails a single opaque or partial pixel independently', () => {
    for (const type of ['opaquePixelCount', 'partialPixelCount'] as const) {
      const values = samples();
      values[1]!.pngAlpha.transparentPixelCount = 3;
      values[1]!.pngAlpha[type] = 1;
      expect(audit(values).status).toBe('fail');
    }
  });
  it('fails missing/duplicate expected phases and never accepts a native matte label', () => {
    expect(audit(samples().slice(1)).status).toBe('fail');
    expect(audit([...samples(), samples()[0]!]).status).toBe('fail');
    expect(audit(samples().map((sample) => ({ ...sample, mode: 'MCP-matte' }))).status).toBe(
      'fail',
    );
  });
  it('fails malformed/count-inconsistent/wrong-dimension evidence', () => {
    for (const change of [
      { totalPixelCount: 5 },
      { transparentPixelCount: 3 },
      { transparentPixelCount: -1 },
      { opaquePixelCount: NaN },
      { partialPixelCount: 0.1 },
      { width: 3 },
      { height: 3 },
    ]) {
      const values = samples();
      Object.assign(values[0]!.pngAlpha, change);
      expect(audit(values).status).toBe('fail');
    }
    expect(audit(samples(), { width: 0 }).status).toBe('fail');
    expect(audit(samples(), { phases: [] }).status).toBe('fail');
    expect(audit(samples(), { phases: ['end', 'end'] }).status).toBe('fail');
    expect(audit(samples(), { phases: ['invalid'] }).status).toBe('fail');
  });
  it('strictly parses phase requests and guards true endpoint frame coverage', () => {
    expect(parseTransparentPhases(undefined)).toBeUndefined();
    expect(parseTransparentPhases('start,end')).toEqual(['start', 'end']);
    for (const value of ['', 'Start', 'start,end,', 'end,end', 'all'])
      expect(() => parseTransparentPhases(value)).toThrow();
    expect(() => assertTransparentEndpointFrames(['end'], [0, 40], 42)).toThrow('true End 42');
    expect(() => assertTransparentEndpointFrames(['start'], [4, 42], 42)).toThrow();
    expect(() => assertTransparentEndpointFrames(['start', 'end'], [0, 24, 42], 42)).not.toThrow();
    expect(() => assertTransparentEndpointFrames(['end'], undefined, NaN)).toThrow();
  });
});
