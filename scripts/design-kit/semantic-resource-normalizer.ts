import type { Asset } from '../../packages/scene-model/src/index';

export type NativeResourceAsset = Pick<Asset, 'id' | 'kind'> &
  Partial<Pick<Asset, 'dataUri' | 'licenseText'>>;

/** Normalize regenerated native resource IDs without erasing license content or literal text. */
export function normalizeDescriptorResources<T>(
  descriptor: T,
  assets: readonly NativeResourceAsset[],
  digest: (bytes: string) => string,
): T {
  const resources = new Map<string, string>();
  const licenses = new Map<string, string>();
  for (const asset of assets) {
    resources.set(
      'asset:' + asset.id,
      'resource:' + (asset.dataUri ? digest(asset.dataUri) : 'missing'),
    );
    if (asset.kind === 'font' && asset.licenseText?.trim())
      licenses.set('licenses/' + asset.id + '-LICENSE.txt', 'license:' + digest(asset.licenseText));
  }
  const resolve = (value: unknown): unknown => {
    if (typeof value === 'string') return resources.get(value) ?? value;
    if (Array.isArray(value)) return value.map(resolve);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [key, resolve(nested)]),
      );
    return value;
  };
  const result = resolve(descriptor);
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const fonts = (result as { fonts?: unknown }).fonts;
    if (Array.isArray(fonts))
      for (const font of fonts)
        if (font && typeof font === 'object' && typeof font.licenseSource === 'string')
          font.licenseSource = licenses.get(font.licenseSource) ?? font.licenseSource;
  }
  return result as T;
}
