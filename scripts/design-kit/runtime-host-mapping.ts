/** Self-contained browser callback. Only ordinary descriptor layers are supported. */
export function labelOrdinaryRuntimeHosts(options: {
  tagName: string;
  layerIds: string[];
  layerNames: Record<string, string>;
}): string[] {
  const graphic = document.querySelector(options.tagName);
  if (!graphic?.shadowRoot) throw new Error('Runtime graphic shadow root is missing.');
  const children = [...graphic.shadowRoot.children];
  const surfaces = children.filter(
    (child) => child instanceof HTMLElement && child.dataset.ografCompositionLayers === 'true',
  );
  if (surfaces.length > 1) throw new Error('Runtime composition surface is ambiguous.');
  const root = surfaces[0] ?? graphic.shadowRoot;
  const hosts = [...root.children].filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.style.position === 'absolute',
  );
  if (hosts.length !== options.layerIds.length)
    throw new Error('Runtime DOM host count does not match ordinary descriptor layers.');
  hosts.forEach((host, index) => {
    host.dataset.ografProbeLayerId = options.layerIds[index];
    host.dataset.ografProbeLayerName = options.layerNames[options.layerIds[index]] ?? '';
  });
  return hosts.map((host) => host.dataset.ografProbeLayerId!);
}
