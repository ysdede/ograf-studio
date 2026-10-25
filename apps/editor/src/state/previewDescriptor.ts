import { compileDescriptor } from '@ograf-editor/codegen';
import { resolveAssetValue, type Composition } from '@ograf-editor/scene-model';

/** Live browser previews use data URIs; export compilation retains native refs
 * until its own package-resource rewriting step. */
export function compilePreviewDescriptor(composition: Composition) {
  const descriptor = compileDescriptor(composition);
  return {
    ...descriptor,
    fonts: (descriptor.fonts ?? []).map((font) => ({
      ...font,
      source: resolveAssetValue(font.source, composition.assets),
    })),
  };
}
