import { buildCoordinatedProjectSetArtifacts } from './coordinatedCompile';
import type { ProjectSetDocument } from './projectSet';
import type { ExportProfile, SceneRendererPackage } from '@ograf-editor/codegen';
import type { InstalledStudioPlugin } from './pluginSettingsStore';
const scope = self as unknown as {
  onmessage:
    | ((
        event: MessageEvent<{
          set: ProjectSetDocument;
          profile?: ExportProfile;
          installed?: readonly InstalledStudioPlugin[];
          sceneRenderers?: readonly SceneRendererPackage[];
        }>,
      ) => void)
    | null;
  postMessage(value: unknown): void;
};
scope.onmessage = (event) => {
  try {
    const started = performance.now();
    const artifacts = buildCoordinatedProjectSetArtifacts(
      event.data.set,
      event.data.profile,
      event.data.installed,
      event.data.sceneRenderers,
    );
    scope.postMessage({ type: 'complete', artifacts, elapsedMs: performance.now() - started });
  } catch (cause) {
    scope.postMessage({
      type: 'error',
      message: cause instanceof Error ? cause.message : String(cause),
    });
  }
};
