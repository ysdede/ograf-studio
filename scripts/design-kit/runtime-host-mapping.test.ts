import { afterEach, describe, expect, it, vi } from 'vitest';
import { labelOrdinaryRuntimeHosts } from './runtime-host-mapping';

class Host {
  style = { position: 'absolute' };
  dataset: Record<string, string> = {};
  children: Host[] = [];
  shadowRoot?: { children: Host[] };
}

async function map(root: Host[]) {
  const graphic = new Host();
  graphic.shadowRoot = { children: root };
  vi.stubGlobal('HTMLElement', Host);
  vi.stubGlobal('document', { querySelector: () => graphic });
  return labelOrdinaryRuntimeHosts({
    tagName: 'test-graphic',
    layerIds: ['a', 'b'],
    layerNames: { a: 'Artwork', b: 'Glass' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('ordinary runtime host mapping', () => {
  it('maps direct ordinary layers in native order', async () => {
    const layers = [new Host(), new Host()];
    expect(await map(layers)).toEqual(['a', 'b']);
    expect(layers[1].dataset.ografProbeLayerName).toBe('Glass');
  });
  it.each(['backdrop', 'crop'])(
    'maps the %s composition surface without counting the surface as a layer',
    async (kind) => {
      const surface = new Host();
      surface.dataset.ografCompositionLayers = 'true';
      if (kind === 'crop') surface.dataset.ografCanvasCrop = 'true';
      surface.children = [new Host(), new Host()];
      expect(await map([surface])).toEqual(['a', 'b']);
      expect(surface.dataset.ografProbeLayerId).toBeUndefined();
    },
  );
  it('rejects missing layers rather than silently remapping them', async () => {
    await expect(map([new Host()])).rejects.toThrow(/host count/);
  });
});
