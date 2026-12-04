import { loadSceneRendererPackages, type SceneRendererPackage } from '@ograf-editor/codegen';

const installed = new Map<string, SceneRendererPackage>();

export function installedSceneRenderers(): readonly SceneRendererPackage[] {
  return [...installed.values()];
}

export function hasInstalledSceneRenderer(id: string): boolean {
  return installed.has(id);
}

/** Load packages from the Studio host's trusted installation directory, never from a project URL. */
export async function initializeSceneRenderers(): Promise<void> {
  const base = new URL(import.meta.env.BASE_URL + 'scene-renderers/', location.origin);
  const manifest = await fetch(new URL('index.json', base), { redirect: 'error' });
  if (manifest.status === 404 || !manifest.headers.get('content-type')?.includes('json')) return;
  if (!manifest.ok) throw new Error('Could not load the Studio scene renderer index.');
  const packages = await loadSceneRendererPackages(await manifest.json(), async (path) => {
    const response = await fetch(new URL(path, base), { redirect: 'error' });
    if (!response.ok) throw new Error('Could not load 3D scene renderer ' + path + '.');
    return new Uint8Array(await response.arrayBuffer());
  });
  const { registerSceneRenderer } = await import('@ograf-editor/ograf-runtime');
  for (const { id, source } of packages) {
    installed.set(id, { id, source });
    let module: Promise<unknown> | undefined;
    registerSceneRenderer(id, () => {
      if (!module) {
        const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
        module = import(/* @vite-ignore */ url).finally(() => URL.revokeObjectURL(url));
      }
      return module;
    });
  }
}
