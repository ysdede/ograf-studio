import { describe, expect, it } from 'vitest';
import { parseNativeProbeArgs } from './native-probe-args';

const base = [
  '--design',
  'N:\\project\\design-workspaces\\pilot.json',
  '--mcp',
  'http://127.0.0.1:4319/mcp',
  '--editor',
  'http://127.0.0.1:5174',
  '--playwright-module',
  'C:\\playwright\\index.js',
  '--executable',
  'C:\\chrome.exe',
];

describe('native design probe arguments', () => {
  it('requires an absolute JSON design path and all local runtime inputs', () => {
    expect(() => parseNativeProbeArgs(base.slice(2))).toThrow('Required option --design');
    expect(() => parseNativeProbeArgs([...base.slice(0, 2), '--mcp', 'x'])).toThrow(
      'Required option --editor',
    );
    expect(() => parseNativeProbeArgs(['--design', 'pilot.json', ...base.slice(2)])).toThrow(
      'absolute path',
    );
    expect(() => parseNativeProbeArgs(['--design', 'N:\\pilot.txt', ...base.slice(2)])).toThrow(
      '.json',
    );
  });

  it('rejects duplicate, unknown, missing-value, and duplicate frame arguments', () => {
    expect(() => parseNativeProbeArgs([...base, '--mcp', 'http://127.0.0.1:4319'])).toThrow(
      'only once',
    );
    expect(() => parseNativeProbeArgs([...base, '--mystery'])).toThrow('Unknown option');
    expect(() => parseNativeProbeArgs([...base, '--frames'])).toThrow('requires a value');
    expect(() => parseNativeProbeArgs([...base, '--frames', '2,2'])).toThrow('duplicates');
  });

  it('parses explicit certification and rejects lifecycle frames outside native duration', () => {
    const args = parseNativeProbeArgs([...base, '--frames', '0,4,8', '--certify'], 8);
    expect(args.frames).toEqual([0, 4, 8]);
    expect(args.certify).toBe(true);
    expect(() => parseNativeProbeArgs([...base, '--frames', '0,9'], 8)).toThrow(
      'beyond the native total',
    );
    expect(() => parseNativeProbeArgs([...base, '--certify', '--certify'])).toThrow('only once');
  });
});

describe('native transparency request arguments', () => {
  it('requires certification and preserves supported phase expectations', () => {
    expect(() => parseNativeProbeArgs([...base, '--expect-transparent', 'start,end'], 42)).toThrow(
      'requires --certify',
    );
    expect(
      parseNativeProbeArgs([...base, '--certify', '--expect-transparent', 'start,end'], 42)
        .expectTransparent,
    ).toEqual(['start', 'end']);
  });
  it('rejects custom frames that omit the actual native endpoints', () => {
    expect(() =>
      parseNativeProbeArgs(
        [...base, '--certify', '--expect-transparent', 'end', '--frames', '0,40'],
        42,
      ),
    ).toThrow('true End 42');
    expect(() =>
      parseNativeProbeArgs(
        [...base, '--certify', '--expect-transparent', 'start', '--frames', '4,42'],
        42,
      ),
    ).toThrow('Start 0');
    expect(
      parseNativeProbeArgs(
        [...base, '--certify', '--expect-transparent', 'start,end', '--frames', '0,24,42'],
        42,
      ).frames,
    ).toEqual([0, 24, 42]);
  });
  it('rejects duplicate flags, missing values and unsupported phase labels', () => {
    expect(() =>
      parseNativeProbeArgs(
        [...base, '--certify', '--expect-transparent', 'end', '--expect-transparent', 'start'],
        42,
      ),
    ).toThrow('only once');
    expect(() => parseNativeProbeArgs([...base, '--certify', '--expect-transparent'], 42)).toThrow(
      'requires a value',
    );
    expect(() =>
      parseNativeProbeArgs([...base, '--certify', '--expect-transparent', 'all'], 42),
    ).toThrow('requires start');
  });
});
