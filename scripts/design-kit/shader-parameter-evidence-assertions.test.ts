import { describe, expect, it } from 'vitest';
import {
  assertShaderParameterPixelProof,
  type ShaderParameterPixelProof,
} from './shader-parameter-evidence-assertions';
const valid = (): ShaderParameterPixelProof => ({
  explicitParameter: [64, 64, 64, 255],
  dataBefore: [64, 64, 64, 255],
  dataAfter: [191, 191, 191, 255],
  keyedBefore: [127, 127, 127, 255],
  keyedAfter: [127, 127, 127, 255],
  outside: [255, 255, 255, 255],
});
describe('decoded exported shader parameter evidence', () => {
  it('accepts observed explicit/data/key output with opaque alpha', () =>
    expect(() => assertShaderParameterPixelProof(valid())).not.toThrow());
  it('rejects an updateAction which leaves data pixels unchanged', () => {
    const proof = valid();
    proof.dataAfter = proof.dataBefore;
    expect(() => assertShaderParameterPixelProof(proof)).toThrow('data-bound updateAction result');
  });
  it('rejects data overriding the keyed property', () => {
    const proof = valid();
    proof.keyedAfter = proof.dataAfter;
    expect(() => assertShaderParameterPixelProof(proof)).toThrow('key-over-data');
  });
  it('rejects invisible shader samples and a nonwhite outside control', () => {
    const proof = valid();
    proof.explicitParameter = [64, 64, 64, 0];
    expect(() => assertShaderParameterPixelProof(proof)).toThrow('explicit shader parameter');
    const matte = valid();
    matte.outside = [64, 64, 64, 255];
    expect(() => assertShaderParameterPixelProof(matte)).toThrow('Outside sample');
  });
});
