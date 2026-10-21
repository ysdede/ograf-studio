/** Editorial metadata for the real MCP operations. This is not a second scene DSL. */
export const DOMAIN_KEYS = [
  'visualStructure',
  'elements',
  'typography',
  'paintEffects',
  'brandKit',
  'data',
  'repeatedData',
  'timelineMotion',
  'rulesActions',
  'assetsMedia',
  'advancedRendering',
  'delivery',
] as const;
export type Domain = (typeof DOMAIN_KEYS)[number];

export const DOMAIN_OPERATIONS: Record<Domain, readonly string[]> = {
  visualStructure: [
    'add_canvas_guide',
    'update_canvas_guide',
    'remove_canvas_guide',
    'group_layers',
    'ungroup_layers',
    'rename_layer',
    'reorder_layers',
    'set_layer_flags',
    'set_layer_layout',
    'set_layer_semantics',
    'update_transform',
    'set_composition',
    'set_composition_layout',
    'create_timeline_group',
    'rename_timeline_group',
    'set_timeline_group_color',
    'ungroup_timeline_group',
    'add_modifier',
    'update_modifier',
    'remove_modifier',
    'duplicate_modifier',
    'reorder_modifiers',
  ],
  elements: [
    'add_layer',
    'update_element',
    'remove_layer',
    'create_bug',
    'create_clock',
    'create_lower_third',
    'create_scoreboard',
    'create_ticker',
  ],
  typography: [], // Native text is authored through add_layer/update_element.
  paintEffects: [
    'add_effect',
    'duplicate_effect',
    'remove_effect',
    'reorder_effects',
    'update_effect',
    'update_effects',
  ],
  brandKit: [
    'set_design_system_name',
    'upsert_design_token',
    'remove_design_token',
    'bind_design_token',
    'unbind_design_token',
    'apply_style_pack',
    'remove_style_pack',
  ],
  data: [
    'add_data_field',
    'update_data_field',
    'remove_data_field',
    'set_layer_binding',
    'set_layer_bindings',
  ],
  repeatedData: [
    'create_repeater',
    'duplicate_group',
    'create_runtime_collection',
    'update_runtime_collection',
    'remove_runtime_collection',
    'save_component',
    'instantiate_component',
    'update_component_from_layers',
    'refresh_component_instances',
    'rename_component',
    'remove_component',
    'update_component_layer',
    'update_component_field',
    'reset_component_overrides',
    'make_component_unique',
  ],
  timelineMotion: [
    'add_lifecycle_step',
    'remove_lifecycle_step',
    'move_lifecycle_keyframe',
    'rename_lifecycle_keyframe',
    'set_transition',
    'retime_animation_phase',
    'set_property_key',
    'set_property_track',
    'set_property_key_easing',
    'move_property_key',
    'remove_property_key',
    'stagger_property_track',
    'set_layer_loop',
    'remove_layer_loop',
    'set_loop_property_track',
    'set_layer_motion',
    'apply_animation_preset',
  ],
  rulesActions: [
    'set_layer_visual_rules',
    'add_custom_action',
    'update_custom_action',
    'remove_custom_action',
  ],
  assetsMedia: [
    'add_asset',
    'update_asset',
    'remove_asset',
    'add_media_cue',
    'update_media_cue',
    'remove_media_cue',
    'set_layer_crop',
  ],
  advancedRendering: [
    'edit_path',
    'set_layer_mask',
    'set_layer_lighting',
    'set_tiling_pattern',
    'remove_tiling_pattern',
    'remove_renderer_plugin',
    'remove_animation_preset_plugin',
  ],
  delivery: ['set_project_metadata'],
};

export function operationDomain(type: string): Domain {
  const matches = DOMAIN_KEYS.filter((key) => DOMAIN_OPERATIONS[key].includes(type));
  if (matches.length !== 1)
    throw new Error(
      `Operation coverage gap: ${type} has ${matches.length} primary domains. Review the current source contract.`,
    );
  return matches[0]!;
}

/** Fail when source adds/removes an operation without a reviewed coverage decision. */
export function assertOperationCoverage(types: readonly string[]): void {
  const actual = new Set(types);
  for (const type of actual) operationDomain(type);
  for (const [domain, expected] of Object.entries(DOMAIN_OPERATIONS))
    for (const type of expected)
      if (!actual.has(type))
        throw new Error(`Removed operation remains in ${domain} coverage: ${type}`);
}

export function operationDomains(operation: Record<string, any>): Domain[] {
  const domains = new Set<Domain>([operationDomain(operation.type)]);
  // Recipes materialize editable text, fields, paint and motion; they are not opaque elements.
  // See scene-model/{semanticRecipes,broadcastRecipes}.ts and their authoring-core callers.
  if (
    [
      'create_bug',
      'create_clock',
      'create_lower_third',
      'create_scoreboard',
      'create_ticker',
    ].includes(operation.type)
  ) {
    for (const domain of ['typography', 'data', 'paintEffects', 'timelineMotion'] as const)
      domains.add(domain);
    if (operation.type !== 'create_lower_third' || operation.stylePack) domains.add('brandKit');
  }
  const element = operation.element ?? operation.patch ?? {};
  if (operation.type === 'add_layer' && operation.kind === 'text') domains.add('typography');
  if (
    operation.type === 'update_element' &&
    ['content', 'fontFamily', 'fontSize', 'fontWeight', 'runs', 'autoFit', 'textAnimation'].some(
      (key) => key in element,
    )
  )
    domains.add('typography');
  if (['add_layer', 'update_element'].includes(operation.type)) {
    if (
      ['fill', 'color', 'strokePaint', 'strokeColor', 'strokeWidth'].some(
        (key) => key in element,
      ) ||
      operation.effects
    )
      domains.add('paintEffects');
    if (element.textAnimation) domains.add('timelineMotion');
    if (
      ['image', 'image-sequence', 'lottie'].includes(operation.kind) ||
      ['src', 'frames', 'animationData'].some((key) => key in element)
    )
      domains.add('assetsMedia');
    if (['path', 'pattern'].includes(operation.kind)) domains.add('advancedRendering');
  }
  if (operation.type === 'set_layer_flags' && operation.blendMode) domains.add('paintEffects');
  if (operation.type === 'set_layer_layout') {
    if (operation.motionPath || operation.clipChildren || operation.autoLayout)
      domains.add('advancedRendering');
    if (operation.updateTransition) domains.add('timelineMotion');
  }
  return [...domains];
}

export function usedDomains(pack: {
  assets: unknown[];
  batches: { operations: Record<string, any>[] }[];
}): Set<Domain> {
  // These are always declared by the envelope, even without a set_* batch.
  const used = new Set<Domain>(['visualStructure', 'timelineMotion', 'delivery']);
  if (pack.assets.length) used.add('assetsMedia');
  for (const batch of pack.batches)
    for (const operation of batch.operations)
      for (const domain of operationDomains(operation)) used.add(domain);
  return used;
}

/** An explicit v1 draft migration: preserve authored content/target, require human review. */
export function migrateV1Draft(raw: any) {
  if (raw?.formatVersion !== 1) throw new Error('migrate-v1 expects a version 1 design package.');
  const draft = structuredClone(raw);
  draft.formatVersion = 2;
  draft.stage = 'starter';
  draft.delivery = {
    profile: 'dual',
    renderer: 'REPLACE — intended renderer and version',
    operatorNotes: ['REPLACE — operator controls and safe defaults'],
  };
  draft.domains = Object.fromEntries(
    DOMAIN_KEYS.map((domain) => [
      domain,
      {
        status: 'blocked',
        gap: `REPLACE — review the migrated ${domain} domain`,
      },
    ]),
  );
  draft.brief.limitations.push(
    'Migrated v1 draft: source target retained; domain decisions, output profile and renderer require review.',
  );
  return draft;
}

export function submissionIssues(pack: {
  stage: string;
  domains: Record<string, { status: string; gap?: string }>;
}): string[] {
  const issues: string[] = [];
  if (pack.stage !== 'production')
    issues.push(`Stage ${pack.stage} is not a production submission.`);
  for (const [domain, decision] of Object.entries(pack.domains))
    if (decision.status === 'blocked') issues.push(`${domain}: ${decision.gap}`);
  return issues;
}

function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}

export function assertCustomizedProduction(pack: any, examples: any[]): void {
  if (pack.stage !== 'production') return;
  const scene = (value: any) =>
    JSON.stringify(
      canonical(
        Object.fromEntries(
          ['canvas', 'lifecycle', 'assets', 'batches'].map((key) => [key, value[key]]),
        ),
      ),
    );
  if (examples.some((example) => scene(example) === scene(pack)))
    throw new Error(
      'Unchanged contract example cannot be a production design. Replace its native geometry/data/motion and acceptance requirements deliberately.',
    );
}

export function assertLiveSubmission(
  pack: Parameters<typeof submissionIssues>[0],
  additionalIssues: readonly string[] = [],
): void {
  if (pack.stage === 'starter')
    throw new Error(
      'Unreviewed starter cannot be applied live; fill the design decisions before changing its stage.',
    );
  const issues = [...submissionIssues(pack), ...additionalIssues];
  if (pack.stage === 'production' && issues.length)
    throw new Error(`Production requirements remain blocked: ${issues.join('; ')}`);
}
