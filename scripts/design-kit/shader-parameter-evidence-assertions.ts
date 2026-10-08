export type RgbaPixel = readonly [number, number, number, number];

export interface ShaderParameterPixelProof {
  explicitParameter: RgbaPixel;
  dataBefore: RgbaPixel;
  dataAfter: RgbaPixel;
  keyedBefore: RgbaPixel;
  keyedAfter: RgbaPixel;
  outside: RgbaPixel;
}

const EXPECTED = { explicitParameter: 64, dataBefore: 64, dataAfter: 191, keyed: 128 };
const TOLERANCE = 2;

function assertGray(pixel: RgbaPixel, expected: number, label: string): void {
  if (
    pixel.length !== 4 ||
    pixel.some((channel) => !Number.isInteger(channel) || channel < 0 || channel > 255)
  )
    throw new Error(`${label} is not a decoded RGBA8 pixel: ${JSON.stringify(pixel)}.`);
  if (
    pixel[3] !== 255 ||
    pixel.slice(0, 3).some((channel) => Math.abs(channel - expected) > TOLERANCE)
  )
    throw new Error(
      `${label} expected opaque gray ${expected}±${TOLERANCE}; observed ${JSON.stringify(pixel)}.`,
    );
}

/** Assert pixels captured from the real exported Graphic runtime, not imported model values. */
export function assertShaderParameterPixelProof(proof: ShaderParameterPixelProof): void {
  assertGray(proof.explicitParameter, EXPECTED.explicitParameter, 'explicit shader parameter');
  assertGray(proof.dataBefore, EXPECTED.dataBefore, 'data-bound default before updateAction');
  assertGray(proof.dataAfter, EXPECTED.dataAfter, 'data-bound updateAction result');
  assertGray(proof.keyedBefore, EXPECTED.keyed, 'keyed parameter before updateAction');
  assertGray(proof.keyedAfter, EXPECTED.keyed, 'key-over-data parameter after updateAction');
  if (
    proof.outside.length !== 4 ||
    proof.outside[3] !== 255 ||
    proof.outside.slice(0, 3).some((channel) => channel !== 255)
  )
    throw new Error(
      `Outside sample should remain opaque white browser matte: ${JSON.stringify(proof.outside)}.`,
    );
  if (Math.abs(proof.dataAfter[0] - proof.dataBefore[0]) < 64)
    throw new Error(
      'The data-bound shader pixel did not change enough to prove updateAction reached the rendered parameter.',
    );
  if (Math.abs(proof.keyedAfter[0] - proof.dataAfter[0]) < 32)
    throw new Error(
      'The keyed shader pixel does not distinguish key-over-data precedence from the data-only control.',
    );
}
