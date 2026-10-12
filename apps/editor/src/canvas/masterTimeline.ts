import type { Composition } from '@ograf-editor/scene-model';
import { compileDescriptor } from '@ograf-editor/codegen';
import { buildRuntimeTimeline } from '@ograf-editor/ograf-runtime';
import { previewBindingData } from '../state/dataBinding';
import { useTestDataStore } from '../state/testDataStore';

/**
 * Build the paused OGraf frame player used by the editor transport. Seeking evaluates the
 * descriptor at the requested composition frame, independent of the previous DOM pose.
 */
export function buildMasterTimeline(
  composition: Composition,
  layerRefs: Map<string, HTMLElement>,
): ReturnType<typeof buildRuntimeTimeline> {
  // One compiler and one timeline interpreter now power both authoring and the exported graphic.
  // Guides are retained only for the editor canvas; export uses compileDescriptor's default.
  return buildRuntimeTimeline(
    compileDescriptor(composition, { includeGuides: true }),
    layerRefs,
    () => previewBindingData(composition.dataFields, useTestDataStore.getState().values),
  );
}
