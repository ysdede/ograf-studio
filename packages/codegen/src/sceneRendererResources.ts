import {
  getElementMediaPaint,
  isSceneRendererId,
  rendererPackageSha256,
  SCENE_RENDERER_API_VERSION,
  walkElementContents,
  type Element,
} from '@ograf-editor/scene-model';

export interface SceneRendererPackage {
  id: string;
  source: string;
}

const directory = 'scene-renderers/';
const suffix = '/renderer.js';

export function packageSceneRenderers(
  elements: readonly Element[],
  available: readonly SceneRendererPackage[],
) {
  const ids = new Set(
    elements.flatMap((element) =>
      walkElementContents(element).flatMap((entry) => {
        const scene = getElementMediaPaint(entry)?.scene3d;
        return scene ? [scene.provider] : [];
      }),
    ),
  );
  const errors: string[] = [];
  const resources = [];
  for (const id of ids) {
    if (!isSceneRendererId(id)) continue;
    const renderer = available.find((item) => item.id === id);
    if (!renderer?.source) {
      errors.push(`3D scene renderer ${id} is not installed.`);
      continue;
    }
    resources.push({
      path: directory + id + suffix,
      data: renderer.source,
      base64: false,
      mimeType: 'text/javascript',
    });
  }
  return { errors, resources };
}

/** Emit no registration code for a package without 3D scenes. */
export function sceneRendererRegistration(
  paths: readonly string[],
  resolveResource: string,
): string {
  const modules = paths.flatMap((path) => {
    if (!path.startsWith(directory) || !path.endsWith(suffix)) return [];
    const id = path.slice(directory.length, -suffix.length);
    return isSceneRendererId(id) ? [[id, path]] : [];
  });
  return modules
    .map(
      ([id, path]) =>
        `registerSceneRenderer(${JSON.stringify(id)}, () => import(${resolveResource}(${JSON.stringify(path)})));\n`,
    )
    .join('');
}

const maximumBytes = 12 * 1024 * 1024;

export async function loadSceneRendererPackages(
  entries: unknown,
  read: (path: string) => Promise<Uint8Array>,
): Promise<SceneRendererPackage[]> {
  if (!Array.isArray(entries) || entries.length > 16)
    throw new Error('Invalid Studio scene renderer index.');
  const ids = new Set<string>();
  return Promise.all(
    entries.map(async (entry) => {
      if (
        !isSceneRendererId(entry?.id) ||
        entry.apiVersion !== SCENE_RENDERER_API_VERSION ||
        typeof entry.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(entry.sha256)
      )
        throw new Error('Invalid Studio scene renderer entry.');
      const id = entry.id;
      if (ids.has(id)) throw new Error('Duplicate 3D scene renderer ' + id + '.');
      ids.add(id);
      const bytes = await read(id + '/renderer.js');
      if (bytes.byteLength === 0 || bytes.byteLength > maximumBytes)
        throw new Error('Invalid package size for 3D scene renderer ' + id + '.');
      if (rendererPackageSha256(bytes) !== entry.sha256)
        throw new Error('Package digest mismatch for 3D scene renderer ' + id + '.');
      const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return { id, source };
    }),
  );
}
