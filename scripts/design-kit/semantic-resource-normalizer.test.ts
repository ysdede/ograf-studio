import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  normalizeDescriptorResources,
  type NativeResourceAsset,
} from './semantic-resource-normalizer';

const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

function normalize(descriptor: any, assets: NativeResourceAsset[]) {
  return normalizeDescriptorResources(descriptor, assets, digest);
}

describe('compiled descriptor semantic resource normalization', () => {
  it('normalizes regenerated font and license IDs while preserving exact compiled semantics', () => {
    const before = normalize(
      {
        fonts: [
          {
            family: 'Archivo',
            source: 'asset:font-old',
            licenseSource: 'licenses/font-old-LICENSE.txt',
            licenseName: 'OFL 1.1',
          },
        ],
      },
      [
        {
          id: 'font-old',
          kind: 'font',
          dataUri: 'data:font/woff2;base64,AAAA',
          licenseText: 'OFL text\n',
        },
      ],
    );
    const after = normalize(
      {
        fonts: [
          {
            family: 'Archivo',
            source: 'asset:font-new',
            licenseSource: 'licenses/font-new-LICENSE.txt',
            licenseName: 'OFL 1.1',
          },
        ],
      },
      [
        {
          id: 'font-new',
          kind: 'font',
          dataUri: 'data:font/woff2;base64,AAAA',
          licenseText: 'OFL text\n',
        },
      ],
    );

    expect(after).toEqual(before);
  });

  it('retains license label and exact text differences, including a BOM', () => {
    const descriptor = (licenseName: string) => ({
      fonts: [
        {
          family: 'Archivo',
          source: 'asset:f',
          licenseSource: 'licenses/f-LICENSE.txt',
          licenseName,
        },
      ],
    });
    const assets = (licenseText: string): NativeResourceAsset[] => [
      { id: 'f', kind: 'font', dataUri: 'same-font', licenseText },
    ];
    const baseline = normalize(descriptor('OFL 1.1'), assets('License text'));

    expect(normalize(descriptor('OFL 1.1.'), assets('License text'))).not.toEqual(baseline);
    expect(normalize(descriptor('OFL 1.1'), assets('\uFEFFLicense text'))).not.toEqual(baseline);
  });

  it('keeps fonts with shared bytes distinct when their license contents differ', () => {
    const normalized = normalize(
      {
        fonts: [
          { family: 'Face A', source: 'asset:a', licenseSource: 'licenses/a-LICENSE.txt' },
          { family: 'Face B', source: 'asset:b', licenseSource: 'licenses/b-LICENSE.txt' },
        ],
      },
      [
        { id: 'a', kind: 'font', dataUri: 'shared-font', licenseText: 'License A' },
        { id: 'b', kind: 'font', dataUri: 'shared-font', licenseText: 'License B' },
      ],
    );

    expect(normalized.fonts?.[0].source).toBe(normalized.fonts?.[1].source);
    expect(normalized.fonts?.[0].licenseSource).not.toBe(normalized.fonts?.[1].licenseSource);
  });

  it('leaves no-license metadata and unknown license paths detectable', () => {
    const withReference = normalize(
      {
        fonts: [
          { family: 'Face', source: 'asset:f', licenseSource: 'licenses/missing-LICENSE.txt' },
        ],
      },
      [{ id: 'f', kind: 'font', dataUri: 'font-bytes' }],
    );
    const withoutReference = normalize({ fonts: [{ family: 'Face', source: 'asset:f' }] }, [
      { id: 'f', kind: 'font', dataUri: 'font-bytes' },
    ]);

    expect(withReference).not.toEqual(withoutReference);
    expect((withReference.fonts?.[0] as any).licenseSource).toBe('licenses/missing-LICENSE.txt');
  });

  it('keeps existing known asset-reference normalization stable and does not rewrite unknown IDs', () => {
    const result = normalize(
      {
        fonts: [
          { family: 'Known', source: 'asset:known' },
          { family: 'Missing bytes', source: 'asset:empty' },
          { family: 'Unknown', source: 'asset:unknown' },
        ],
        nested: { media: 'asset:known' },
      },
      [
        { id: 'known', kind: 'font', dataUri: 'font-bytes', licenseText: 'License' },
        { id: 'empty', kind: 'font' },
      ],
    );

    expect(result.fonts?.[0].source).toBe(`resource:${digest('font-bytes')}`);
    expect(result.fonts?.[1].source).toBe('resource:missing');
    expect(result.fonts?.[2].source).toBe('asset:unknown');
    expect(result.nested).toEqual({ media: `resource:${digest('font-bytes')}` });
  });
});

it('does not rewrite license-looking literal text or unrelated nested properties', () => {
  const literal = 'licenses/f-LICENSE.txt';
  const result = normalizeDescriptorResources(
    {
      fonts: [{ family: 'Face', source: 'asset:f', licenseSource: literal }],
      layers: [{ content: literal }],
      settings: { licenseSource: literal },
    },
    [{ id: 'f', kind: 'font', dataUri: 'font', licenseText: 'License' }],
    digest,
  );
  expect(result.fonts[0]?.licenseSource).toBe('license:' + digest('License'));
  expect(result.layers[0]?.content).toBe(literal);
  expect(result.settings.licenseSource).toBe(literal);
});
