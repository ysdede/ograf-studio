# Native element authoring guide

This file is the `elements` guide to the native scene model and the authoring surface.

**Done when:** every graphic element uses a listed native kind, and you know its fields.

## Steps

### Native `add_layer` vocabulary

- [ ] 1. Read this guide as the authoring reference for the current source.
      - This guide reflects the current Studio 0.22 development source and the `add_layer` MCP schema.
      - It covers the scene model and the authoring surface.
      - It does not prove that a particular browser, GPU, media decoder, output renderer, or export package displays every input.
- [ ] 2. Use `kind: "rectangle"`.
      - Stored model: rectangle paint, stroke, width and corner radii.
      - Fill is a solid, gradient, shader or media paint where the paint contract supports it.
      - Shader paint needs WebGL2.
      - Media paint follows its embedded or live source contract.
- [ ] 3. Use `kind: "ellipse"`.
      - Stored model: ellipse paint, stroke and width.
      - The paint boundary matches the rectangle kind.
      - Rendering and alpha still need target-renderer evidence.
- [ ] 4. Use `kind: "text"`.
      - Stored model: content, typography, alignment, runs, direction and text animation.
      - The authored text box, font registration, fitting, stroke and actual glyph availability affect pixels.
      - The model and API do not prove a target playout renderer has the same fonts.
- [ ] 5. Use `kind: "image"`.
      - Stored model: `src: string | null`, with an optional shader or media fill.
      - For portable asset references, use `asset:<assetId>` from this composition.
      - The `asset` operation returns the ID.
      - Confirm decode and alpha with the target renderer.
- [ ] 6. Use `kind: "path"`.
      - Stored model: SVG path `d`, viewBox width and height, fill rule, paint and stroke, and optional nine-slice insets.
      - Fill rule is `nonzero` or `evenodd`.
      - Point-edited paths can opt into visible overflow.
      - Old paths remain clipped.
      - Check the actual geometry and paint in the render.
- [ ] 7. Use `kind: "pattern"`.
      - Stored model: a layer that points to a shared composition tiling-pattern resource.
      - `patternId` must identify a current pattern.
      - `set_tiling_pattern` can create the resource and its first ordinary pattern layer.
      - Instances reference one resource.
      - Removing a referenced resource is rejected.
- [ ] 8. Use `kind: "image-sequence"`.
      - Stored model: a frame array, a source fps and a loop flag.
      - Each frame accepts an embedded `data:` URI or an `asset:<assetId>` reference.
      - The reference resolves in this composition.
      - Missing asset references fail validation.
      - Packaging resolves known asset IDs to package resources, while `data:` stays embedded.
      - Decoder availability and timing are renderer evidence.
- [ ] 9. Use `kind: "lottie"`.
      - Stored model: an embedded `animationData` document and a speed value.
      - Supply one complete, self-contained document.
      - The current profile excludes external image and font paths, segmented documents and unsupported mattes.
      - The profile also excludes nonpositive and undecodable embedded images.
      - Expressions are warning-only for the light Canvas profile.
- [ ] 10. Know the `shader` MCP compatibility kind.
      - Stored model: an MCP compatibility kind that materializes a rectangle with a `ShaderPaint` fill.
      - It is not the ordinary stored shape `Element` kind in current authored scenes.
      - `add_layer` does not accept it as an independent shader element payload. Step 12 states the rule.
      - Paint uses GLSL `mainImage`, exposed parameters, a speed/resolution scale and an optional embedded PNG/JPEG `inputImage`.
      - It requires WebGL2.
      - This kind is different from shader effects.

### Audio and shader boundaries

- [ ] 11. Do not send `audio` as a supported `add_layer.kind`.
      - `AudioElement` exists in the scene-model union.
      - Runtime and package compatibility code recognizes audio layers.
      - The current `add_layer.kind` MCP enum does not include `audio`.
      - This guide does not invent an audio-layer operation.
      - This guide does not claim that `add_layer: audio` works.
      - The human request card marks it as modeled but not directly exposed by this operation schema.
      - `audio` must not be sent as a supported kind here until the native schema changes.
- [ ] 12. Do not send `kind: "shader"` as an independent shader element payload.
      - The compatibility branch calls `createShaderPaint`.
      - It stores the result as `rectangle.fill`.
      - Existing imported deprecated shader-shaped elements are migrated to rectangles with shader paint.
      - Do not infer a new `Element.type: "shader"` from the tool's kind label.

### Shared layer geometry and visual properties

- [ ] 13. Add the shared layer properties to every added layer.
      - All added layers carry a name, visibility flags, guide flags and mask flags.
      - All added layers carry a blend mode, authored transform keyframes, effects and semantics.
      - All added layers carry hierarchy and group references.
      - All added layers carry the selected element payload.
      - `transform` can specify `x`, `y`, positive `width` and `height`, `rotation` and `opacity`.
      - `opacity` is in the range 0..1.
      - `transform` also specifies decimal transform origins.
      - Core rounds pixel geometry `x/y/width/height`.
      - Dimensions remain at least one pixel.
      - Rotation, opacity and origins keep decimal precision.
      - `effects` are a separate CSS-like layer stack.
      - `effects` are not the same as paint or blend mode.

### Image and media data

- [ ] 14. Use native `add_asset` to create a project-local asset for image or media data.
      - Use the returned ID as `asset:<id>` where the element supports a source string.
      - Asset IDs must resolve within the same composition for portable OGraf output.
      - A syntactically accepted base64 string is not evidence of valid media bytes.
      - The `image-sequence` can store embedded frame data or composition-local asset references.
      - Lottie embeds JSON.
      - ShaderPaint's optional `inputImage` embeds source bytes.
      - It samples the bytes as `iChannel0`.
      - A live `MediaPaint` source is a renderer hook, not a fetched asset.

### Fillable request card and native examples

- [ ] 15. Use `templates/elements-fields.template.json` to collect the desired kind, composition-local resource selectors, geometry and content settings.
      - This template is an intent card, not a scene DSL.
      - Use `templates/elements-scenario.template.json` for native operations.
      - Replace explicit returned-resource placeholders only after you read the project result.
      - The scenario applies the exposed kinds.
      - The scenario creates a shared pattern through its native operation.
      - The scenario intentionally does not submit `audio` as `add_layer.kind`.

### Source mapping

- [ ] 16. Map each authored choice to its source file.
      - The direct choices and numeric bounds mirror `packages/agent-tools/src/schemas.ts`.
      - Element defaults and compatibility branches are in `packages/scene-model/src/factory.ts` and `packages/authoring-core/src/operations.ts`.
      - Element types are in `packages/scene-model/src/types.ts`.
      - Resource and runtime boundaries also follow `skills/ograf-authoring/references/{ograf-invariants,runtime-boundaries,media-paints,shaders-and-patterns}.md`.

### Evidence boundary

- [ ] 17. Treat the companion MCP test as operation evidence only.
      - The companion MCP test checks operation acceptance and normalized model values.
      - It checks asset and pattern references and alpha endpoints.
      - It checks schema rejection and revision rollback.
      - The test does not decode or render the fixture asset.
      - It does not certify alpha pixels.
      - It does not measure text.
      - It does not run Lottie or image-sequence timing.
      - It does not compile GLSL on a GPU.
      - It does not prove audio authoring support.
      - It does not export or certify.
      - It does not reimport.
      - Those claims require separate renderer or package evidence.
