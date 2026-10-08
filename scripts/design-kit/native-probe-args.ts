import {
  parseTransparentPhases,
  assertTransparentEndpointFrames,
  type TransparentPhase,
} from './transparent-runtime-audit';
export interface NativeProbeArgs {
  design: string;
  mcp: string;
  editor: string;
  playwrightModule: string;
  executable: string;
  frames?: number[];
  certify: boolean;
  expectTransparent?: TransparentPhase[];
}

const valued = new Map([
  ['--design', 'design'],
  ['--mcp', 'mcp'],
  ['--editor', 'editor'],
  ['--playwright-module', 'playwrightModule'],
  ['--executable', 'executable'],
  ['--frames', 'frames'],
  ['--expect-transparent', 'expectTransparent'],
] as const);
const known = new Set([...valued.keys(), '--certify']);

/** Strict, side-effect-free CLI parsing; requested frames are range-checked against native duration. */
export function parseNativeProbeArgs(argv: string[], totalFrames?: number): NativeProbeArgs {
  const values = new Map<string, string>();
  let certify = false;
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index]!;
    if (!known.has(flag)) throw new Error(`Unknown option ${flag}.`);
    if (flag === '--certify') {
      if (certify) throw new Error('Option --certify may appear only once.');
      certify = true;
      continue;
    }
    if (values.has(flag)) throw new Error(`Option ${flag} may appear only once.`);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Option ${flag} requires a value.`);
    values.set(flag, value);
    index++;
  }
  const get = (flag: string) => values.get(flag);
  for (const flag of ['--design', '--mcp', '--editor', '--playwright-module', '--executable'])
    if (!get(flag)) throw new Error(`Required option ${flag}.`);
  const design = get('--design')!;
  if (!/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(design))
    throw new Error('--design must be an absolute path.');
  if (!design.toLowerCase().endsWith('.json')) throw new Error('--design must end in .json.');
  let frames: number[] | undefined;
  const frameInput = get('--frames');
  if (frameInput !== undefined) {
    const parts = frameInput.split(',');
    if (parts.some((part) => !/^\d+$/.test(part)))
      throw new Error('--frames must be a comma-separated list of non-negative integers.');
    frames = [...new Set(parts.map(Number))];
    if (frames.length !== parts.length) throw new Error('--frames cannot contain duplicates.');
    if (totalFrames !== undefined && frames.some((frame) => frame > totalFrames))
      throw new Error(`--frames contains a frame beyond the native total of ${totalFrames}.`);
  }
  const expectTransparent = parseTransparentPhases(get('--expect-transparent'));
  if (expectTransparent && !certify) throw new Error('--expect-transparent requires --certify.');
  if (expectTransparent && totalFrames !== undefined)
    assertTransparentEndpointFrames(expectTransparent, frames, totalFrames);
  return {
    design,
    mcp: get('--mcp')!,
    editor: get('--editor')!,
    playwrightModule: get('--playwright-module')!,
    executable: get('--executable')!,
    ...(frames ? { frames } : {}),
    certify,
    ...(expectTransparent ? { expectTransparent } : {}),
  };
}
