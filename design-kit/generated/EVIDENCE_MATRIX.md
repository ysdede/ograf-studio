# OGraf Studio feature evidence matrix

Studio 0.23.0-rc.1 · commit e893cb9159bcb16be7544ccdf8b07ccb66fc0184 · source digest 36a082d3d40434246a434a3081e2e4ed6dac18f99cbce4a89c31fd1111ef280f

Generated declarations describe source/schema shape only. They do not establish editor, persistence, export, playback, certification or round-trip behavior.

## Family evidence

### visualStructure

Composition, layer ordering, grouping, guides, layout, transforms and timeline organization.

Operations in reviewed slice: `add_canvas_guide`, `add_modifier`, `create_timeline_group`, `duplicate_modifier`, `group_layers`, `remove_canvas_guide`, `remove_layer`, `remove_modifier`, `rename_layer`, `rename_timeline_group`, `reorder_layers`, `reorder_modifiers`, `set_composition`, `set_composition_layout`, `set_layer_flags`, `set_layer_layout`, `set_layer_semantics`, `set_timeline_group_color`, `ungroup_layers`, `ungroup_timeline_group`, `update_canvas_guide`, `update_modifier`, `update_transform`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/visual-structure-elements.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for visualStructure.

### elements

Native rectangle, ellipse, text, image, path, pattern, image-sequence and Lottie elements; recipes expand into editable layers.

Operations in reviewed slice: `add_layer`, `create_bug`, `create_clock`, `create_lower_third`, `create_scoreboard`, `create_ticker`, `update_element`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/visual-structure-elements.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for elements.

### typography

Text content, font, runs, fitting and text animation are element properties, not a separate operation family.

Operations in reviewed slice: `add_layer`, `update_element`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/typography.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for typography.

### paintEffects

Element paints, strokes, effects and blend behavior are modeled in scene types and operation schemas.

Operations in reviewed slice: `add_effect`, `add_layer`, `duplicate_effect`, `remove_effect`, `reorder_effects`, `update_effect`, `update_effects`, `update_element`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/paint-effects.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for paintEffects.

### brandKit

Design tokens and style packs support reusable paint and style decisions; references are authoring metadata.

Operations in reviewed slice: `apply_style_pack`, `bind_design_token`, `remove_design_token`, `remove_style_pack`, `set_design_system_name`, `unbind_design_token`, `upsert_design_token`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/brand-kit.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for brandKit.

### data

Typed fields and layer bindings connect operator-supplied values to native element properties.

Operations in reviewed slice: `add_data_field`, `remove_data_field`, `set_layer_binding`, `set_layer_bindings`, `update_data_field`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/data-bindings.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for data.

### repeatedData

Repeaters, runtime collections and reusable components model repeated or reusable authored groups.

Operations in reviewed slice: `create_repeater`, `create_runtime_collection`, `duplicate_group`, `instantiate_component`, `make_component_unique`, `refresh_component_instances`, `remove_component`, `remove_runtime_collection`, `rename_component`, `reset_component_overrides`, `save_component`, `update_component_field`, `update_component_from_layers`, `update_component_layer`, `update_runtime_collection`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/repetition-layout.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:

### timelineMotion

Lifecycle steps, property tracks, easing, loops and motion are represented by native authoring operations.

Operations in reviewed slice: `add_lifecycle_step`, `apply_animation_preset`, `duplicate_group`, `move_lifecycle_keyframe`, `move_property_key`, `remove_layer_loop`, `remove_lifecycle_step`, `remove_property_key`, `rename_lifecycle_keyframe`, `retime_animation_phase`, `set_composition`, `set_layer_layout`, `set_layer_loop`, `set_layer_motion`, `set_loop_property_track`, `set_property_key`, `set_property_key_easing`, `set_property_track`, `set_transition`, `stagger_property_track`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/timeline-motion.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:

### rulesActions

Visual rules and custom actions are modeled as native scene behavior; execution semantics require runtime evidence.

Operations in reviewed slice: `add_custom_action`, `remove_custom_action`, `set_layer_visual_rules`, `update_custom_action`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/rules-actions.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for rulesActions.

### assetsMedia

Registry assets, media cues, image sequences and Lottie documents have native declarations and operations.

Operations in reviewed slice: `add_asset`, `add_media_cue`, `remove_asset`, `remove_media_cue`, `set_layer_crop`, `update_asset`, `update_media_cue`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/assets-media.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for assetsMedia.

### advancedRendering

Masks, paths, tiling patterns, lighting and shader paint are authored through model properties and operations.

Operations in reviewed slice: `edit_path`, `remove_animation_preset_plugin`, `remove_renderer_plugin`, `remove_tiling_pattern`, `set_layer_lighting`, `set_layer_mask`, `set_tiling_pattern`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/advanced-rendering.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for advancedRendering.

### delivery

Project metadata and declared save, validation, certification and package-export tools exist; no live artifact claim is made.

Operations in reviewed slice: `set_project_metadata`

| Stage | Status | Evidence / limit |
| --- | --- | --- |
| source | source-backed | Model declaration and relevant test-file reference. This records neither test execution nor editor behavior/playback. (`packages/scene-model/src/types.ts`, `scripts/design-kit/delivery.test.ts`) |
| mcp | schema-exposed | Operation shape is exposed by the MCP schema; this does not assert a live server/session call. (`packages/agent-tools/src/schemas.ts`) |
| editor | unverified | Current editor interaction and resulting state have not been captured for this family. |
| persistence | unverified | No identified current .ogs artifact is attached as evidence. |
| compileExport | unverified | No current compile/export artifact or certification result is attached. |
| runtime | unverified | Types and source tests do not establish rendered playback. |
| reimport | unverified | No current export/re-import comparison is attached. |

Coverage gaps:
- guide: No guide contains a family-specific field/source section for delivery.

## Native source inventory

Element kinds: ticker, rectangle, ellipse, chart, text, image, path, pattern, image-sequence, lottie

Field types: text, textarea, number, integer, duration-ms, percentage, boolean, color, gradient, image-url, file-path, select, select-multiple, object, array

Feature sections: cropping, semantics, semanticAuthoring, designSystem, loopAnimation, bindings, modifiers, composableEffects, tiling, masking, assets, mediaCues, reusableComponents

MCP operation declarations: 99

### Operations

| Operation | Domain | Required inputs | Inputs |
| --- | --- | --- | --- |
| add_asset | assetsMedia | type, name, mimeType, data | type, compositionId, name, mimeType, fontFamily, fontWeight, fontStyle, packagePath, licenseName, licenseUrl, licenseText, data |
| add_canvas_guide | visualStructure | type, axis, position | type, compositionId, axis, position |
| add_custom_action | rulesActions | type, actionId | type, compositionId, actionId, name, description |
| add_data_field | data | type, fieldType, key | type, defaultTokenId, compositionId, fieldType, key, label, description, defaultValue, required, exposeToOgraf, options, constraints, fileExtensions, properties, items |
| add_effect | paintEffects | type, effectType | type, compositionId, layerId, layerName, groupId, effectType, patch, index |
| add_layer | elements | type, kind | type, compositionId, kind, name, transform, element, effects, index |
| add_lifecycle_step | timelineMotion | type | type, compositionId, name |
| add_media_cue | assetsMedia | type, cue | type, compositionId, cue |
| add_modifier | visualStructure | type, modifierType | type, compositionId, layerId, layerName, modifierType, params, name, enabled, index |
| apply_animation_preset | timelineMotion | type, reference, presetId, side, durationFrames | type, compositionId, layerId, layerName, reference, presetId, side, target, durationFrames, offsetFrames, delayFrames, staggerFrames, parameters |
| apply_style_pack | brandKit | type, stylePack | type, compositionId, stylePack, bindLayers |
| bind_design_token | brandKit | type, targetProperty | type, compositionId, layerId, layerName, tokenId, tokenKey, targetProperty |
| create_bug | elements | type | type, compositionId, stylePack, name, placement, content, fieldKey, fieldKeys, speedPixelsPerSecond, motion |
| create_clock | elements | type | type, compositionId, stylePack, name, placement, content, fieldKey, fieldKeys, speedPixelsPerSecond, motion |
| create_lower_third | elements | type | type, compositionId, stylePack, name, placement, content, fieldKeys, theme, motion |
| create_repeater | repeatedData | type, layerIds, items | type, compositionId, name, layerIds, items, direction, gap |
| create_runtime_collection | repeatedData | type, offsetPerItem | type, compositionId, name, fieldId, fieldKey, layerIds, layerNames, groupId, offsetPerItem, capacity, overflow, itemKeyPath, sortPath, sortDirection, pageSize, page |
| create_scoreboard | elements | type | type, compositionId, stylePack, name, placement, content, fieldKey, fieldKeys, speedPixelsPerSecond, motion |
| create_ticker | elements | type | type, compositionId, stylePack, name, placement, content, fieldKey, fieldKeys, speedPixelsPerSecond, motion |
| create_timeline_group | visualStructure | type, layerIds | type, compositionId, layerIds, name, color |
| duplicate_effect | paintEffects | type, effectId | type, compositionId, layerId, layerName, groupId, effectId |
| duplicate_group | repeatedData | type, source, count | type, compositionId, source, count, transformOffset, frameOffset, namePattern, bindings, fieldKeyRewrite, labelRewrite |
| duplicate_modifier | visualStructure | type, modifierId | type, compositionId, layerId, layerName, modifierId |
| edit_path | advancedRendering | type, edit | type, compositionId, layerId, layerName, frame, edit |
| group_layers | visualStructure | type, layerIds | type, compositionId, layerIds |
| instantiate_component | repeatedData | type, componentId | type, compositionId, componentId, instanceId, offset, linked |
| make_component_unique | repeatedData | type, instanceId | type, compositionId, instanceId, name |
| move_lifecycle_keyframe | timelineMotion | type, keyframeId, frame | type, compositionId, keyframeId, frame |
| move_property_key | timelineMotion | type, property, keyframeId, frame | type, compositionId, layerId, layerName, property, keyframeId, frame |
| refresh_component_instances | repeatedData | type, componentId | type, compositionId, componentId, instanceIds |
| remove_animation_preset_plugin | advancedRendering | type, reference | type, compositionId, reference |
| remove_asset | assetsMedia | type, assetId | type, compositionId, assetId, force |
| remove_canvas_guide | visualStructure | type, guideId | type, compositionId, guideId |
| remove_component | repeatedData | type, componentId | type, compositionId, componentId |
| remove_custom_action | rulesActions | type, actionId | type, compositionId, actionId |
| remove_data_field | data | type, fieldId | type, compositionId, fieldId, force |
| remove_design_token | brandKit | type, tokenId | type, compositionId, tokenId, force |
| remove_effect | paintEffects | type, effectId | type, compositionId, layerId, layerName, groupId, effectId |
| remove_layer | elements | type | type, compositionId, layerId, layerName |
| remove_layer_loop | timelineMotion | type | type, compositionId, layerId, layerName |
| remove_lifecycle_step | timelineMotion | type, keyframeId | type, compositionId, keyframeId |
| remove_media_cue | assetsMedia | type, cueId | type, compositionId, cueId |
| remove_modifier | visualStructure | type, modifierId | type, compositionId, layerId, layerName, modifierId |
| remove_property_key | timelineMotion | type, property, keyframeId | type, compositionId, layerId, layerName, property, keyframeId |
| remove_renderer_plugin | advancedRendering | type, reference | type, compositionId, reference |
| remove_runtime_collection | repeatedData | type, collectionId | type, compositionId, collectionId |
| remove_style_pack | brandKit | type | type, compositionId |
| remove_tiling_pattern | advancedRendering | type, patternId | type, compositionId, patternId |
| rename_component | repeatedData | type, componentId, name | type, compositionId, componentId, name |
| rename_layer | visualStructure | type, name | type, compositionId, layerId, layerName, name |
| rename_lifecycle_keyframe | timelineMotion | type, keyframeId, name | type, compositionId, keyframeId, name |
| rename_timeline_group | visualStructure | type, groupId, name | type, compositionId, groupId, name |
| reorder_effects | paintEffects | type, effectIds | type, compositionId, layerId, layerName, groupId, effectIds |
| reorder_layers | visualStructure | type, layerIds | type, compositionId, layerIds |
| reorder_modifiers | visualStructure | type, modifierIds | type, compositionId, layerId, layerName, modifierIds |
| reset_component_overrides | repeatedData | type, layerIds | type, compositionId, layerIds, paths |
| retime_animation_phase | timelineMotion | type, phase, targetFrames | type, compositionId, phase, targetFrames |
| save_component | repeatedData | type, layerIds, name | type, compositionId, scope, layerIds, name |
| set_composition | visualStructure | type | type, compositionId, name, width, height, frameRate, updateTransitionFrames, updateInterruption, backgroundColor, crop |
| set_composition_layout | visualStructure | type, patch | type, compositionId, patch |
| set_design_system_name | brandKit | type, name | type, compositionId, name |
| set_layer_binding | data | type, binding | type, compositionId, layerId, layerName, binding |
| set_layer_bindings | data | type, bindings | type, compositionId, layerId, layerName, bindings |
| set_layer_crop | assetsMedia | type, crop | type, compositionId, layerId, layerName, crop, coordinateSpace, frame |
| set_layer_flags | visualStructure | type | type, compositionId, layerId, layerName, isVisible, isGuide, isMaskOnly, blendMode |
| set_layer_layout | visualStructure | type | type, compositionId, layerId, layerName, isLocked, clipChildren, groupId, parentId, constraints, autoLayout, updateTransition, motionPath |
| set_layer_lighting | advancedRendering | type, link | type, compositionId, layerId, layerName, link |
| set_layer_loop | timelineMotion | type | type, compositionId, layerId, layerName, name, activation, durationFrames, phaseOffsetFrames, repeatCount, timing |
| set_layer_mask | advancedRendering | type | type, compositionId, layerId, layerName, sourceLayerId, sourceLayerName, mode, inverted, hideSource |
| set_layer_motion | timelineMotion | type, side, spec | type, compositionId, layerId, layerName, side, spec |
| set_layer_semantics | visualStructure | type, patch | type, compositionId, layerId, layerName, patch |
| set_layer_visual_rules | rulesActions | type, rules | type, compositionId, layerId, layerName, rules |
| set_loop_property_track | timelineMotion | type, property, keys | type, compositionId, layerId, layerName, property, keys, replace |
| set_project_metadata | delivery | type | type, thumbnailFrame, id, name, description, version, author, supportsRealTime, supportsNonRealTime |
| set_property_key | timelineMotion | type, property, frame, value | type, compositionId, layerId, layerName, property, frame, value, easing, curve |
| set_property_key_easing | timelineMotion | type, property, keyframeId, easing | type, compositionId, layerId, layerName, property, keyframeId, easing, curve |
| set_property_track | timelineMotion | type, property, keys | type, compositionId, layerId, layerName, property, keys, replace |
| set_tiling_pattern | advancedRendering | type, patch | type, compositionId, patternId, patternName, patch, createLayer |
| set_timeline_group_color | visualStructure | type, groupId, color | type, compositionId, groupId, color |
| set_transition | timelineMotion | type, transitionId | type, compositionId, transitionId, durationFrames, easing |
| stagger_property_track | timelineMotion | type, property, keys, frameOffset | type, compositionId, layerIds, layerNamePattern, property, keys, frameOffset, replace |
| unbind_design_token | brandKit | type, targetProperty | type, compositionId, layerId, layerName, targetProperty |
| ungroup_layers | visualStructure | type | type, compositionId, layerIds, groupId |
| ungroup_timeline_group | visualStructure | type, groupId | type, compositionId, groupId |
| update_asset | assetsMedia | type, assetId | type, compositionId, assetId, name, fontFamily, fontWeight, fontStyle, packagePath, licenseName, licenseUrl, licenseText |
| update_canvas_guide | visualStructure | type, guideId, position | type, compositionId, guideId, position |
| update_component_field | repeatedData | type, componentId, fieldId, patch | type, compositionId, componentId, fieldId, patch |
| update_component_from_layers | repeatedData | type, componentId, layerIds | type, compositionId, componentId, layerIds |
| update_component_layer | repeatedData | type, componentId, sourceLayerId, patch | type, compositionId, componentId, sourceLayerId, patch |
| update_custom_action | rulesActions | type, actionId | type, compositionId, actionId, nextActionId, name, description |
| update_data_field | data | type | type, defaultTokenId, compositionId, fieldId, fieldKey, fieldType, key, label, description, defaultValue, required, exposeToOgraf, options, constraints, fileExtensions, properties, items |
| update_effect | paintEffects | type, effectId, patch | type, compositionId, layerId, layerName, groupId, effectId, patch, scope, frame |
| update_effects | paintEffects | type, patch | type, compositionId, layerId, layerName, scope, frame, patch |
| update_element | elements | type, patch | type, compositionId, layerId, layerName, patch |
| update_media_cue | assetsMedia | type, cueId, patch | type, compositionId, cueId, patch |
| update_modifier | visualStructure | type, modifierId, patch | type, compositionId, layerId, layerName, modifierId, patch, scope, frame |
| update_runtime_collection | repeatedData | type, collectionId | type, compositionId, collectionId, name, fieldId, fieldKey, layerIds, layerNames, groupId, offsetPerItem, capacity, overflow, itemKeyPath, sortPath, sortDirection, pageSize, page |
| update_transform | visualStructure | type, patch | type, compositionId, layerId, layerName, scope, frame, patch |
| upsert_design_token | brandKit | type, key, tokenType, value | type, compositionId, tokenId, key, name, tokenType, value, description |

### Element properties

- **rectangle:** type: 'rectangle'; fill: Paint; strokeColor: string; strokeWidth: number; borderRadius: CornerRadii
- **ellipse:** type: 'ellipse'; fill: Paint; strokeColor: string; strokeWidth: number
- **chart:** type: 'chart'; fill?: Paint; provider?: RendererPluginReference | null; preset: ChartPreset; data: {
    /** Canonical source. Derived labels/datasets must be regenerated from these rows. */
    mode?: 'counts' | 'percentages';
    rows?: ChartDataRow[];
    seriesLabel?: string;
    color?: string;
    labels: string[];
    datasets: Array<{
      label: string;
      data: number[];
      backgroundColor: string | string[];
      borderColor: string;
    }>;
  }; textColor: string; fontSize: number; showLegend: boolean; showGrid: boolean; presentation?: ChartPresentation; animation?: ChartAnimation; markAnimations?: ChartMarkAnimations
- **text:** type: 'text'; content: string; color: string; fill?: Paint; strokeColor: string; strokePaint?: ShaderPaint; strokeWidth: number; fontFamily: string; fontSize: number; fontWeight: number; fontVariantNumeric?: FontVariantNumeric; textAlign: 'left' | 'center' | 'right'; lineHeight: number; letterSpacing: number; textTransform: 'none' | 'uppercase' | 'lowercase' | 'capitalize'; verticalAlign: 'top' | 'middle' | 'bottom'; baselineShift: number; minFontSize: number; overflowPolicy: 'visible' | 'clip' | 'ellipsis'; overflowWrap?: 'normal' | 'anywhere'; autoFit: 'auto-size' | 'shrink-to-fit' | 'fit-to-width' | 'squeeze' | 'fixed'; runs: TextRun[]; direction: 'auto' | 'ltr' | 'rtl'; language: string; textAnimation: TextAnimation; crawl?: TextCrawl; clock?: ClockTimerSettings
- **image:** type: 'image'; src: string | null; fit?: MediaPaintFit; crop?: SourceCrop; fill?: ShaderPaint | MediaPaint
- **path:** type: 'path'; overflow?: 'visible'; d: string; fill: Paint; fillRule: 'nonzero' | 'evenodd'; strokeColor: string; strokeWidth: number; viewBoxWidth: number; viewBoxHeight: number; stretchInsets?: { left: number; right: number; top: number; bottom: number }
- **pattern:** type: 'pattern'; patternId: string; definition?: TilingPattern; fill: Paint; strokeColor: string; strokeWidth: number
- **image-sequence:** type: 'image-sequence'; frames: string[]; fps: number; loop: boolean; fit?: MediaPaintFit; crop?: SourceCrop; fill?: ShaderPaint | MediaPaint
- **lottie:** type: 'lottie'; animationData: LottieAnimationData | null; speed: number; fill?: ShaderPaint | MediaPaint
- **shader:** type: 'shader'; name?: string; fragmentSource: string; speed: number; resolutionScale: number; parameters: Record<string, ShaderParameterValue>; inputImage?: ShaderImageInput; packProvenance?: ShaderPackProvenance
- **media:** type: 'media'; source: MediaPaintSource; fit: MediaPaintFit; crop?: SourceCrop; positionX: number; positionY: number; loop: boolean; speed: number; offsetMs: number; trimEndMs: number | null; timelineStartMs: number; muted: true
- **audio:** type: 'audio'; src: string | null; volume: number; loop: boolean; trimStartMs: number; trimEndMs: number | null; timelineStartMs: number
- **ticker:** type: 'ticker'; items: TickerItem[]; speedPixelsPerSecond: number; gap: number; direction: 'left' | 'right'; textDirection: 'auto' | 'ltr' | 'rtl'; updatePolicy?: 'next-appearance' | 'immediate'; entryFade: number; exitFade: number; fadeSoftness: number; background?: Paint
- **playout:** type: 'playout'; operation: 'take' | 'update' | 'out' | 'clear'; slotId: string; stateId?: string; data?: Record<string, FieldValue>

## Drift and remaining holes

Capabilities missing an overlay decision: none
Overlay decisions stale against source: none

Current-family guides, examples, and tests are reported independently above. A broad file-name match only indexes candidate evidence and must receive review before being treated as complete.
