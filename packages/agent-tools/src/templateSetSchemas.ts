import * as z from 'zod/v4';

const id = z.string().min(1);
const position = {
  targetTemplateId: id.nullable().optional(),
  side: z.enum(['before', 'after']).default('after'),
};
const layout = z
  .object({
    showRulers: z.boolean().optional(),
    showActionSafe: z.boolean().optional(),
    showTitleSafe: z.boolean().optional(),
    showCenterMarker: z.boolean().optional(),
    dimOutsideCanvas: z.boolean().optional(),
    snappingEnabled: z.boolean().optional(),
    snapToGrid: z.boolean().optional(),
    snapToGuides: z.boolean().optional(),
    snapToLayers: z.boolean().optional(),
    gridSize: z.number().int().positive().optional(),
    snapThreshold: z.number().int().nonnegative().optional(),
    boundsMode: z.enum(['allow', 'contain']).optional(),
    overflowPreview: z.enum(['visible', 'clip']).optional(),
  })
  .strict();
export const templateSetOperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create'), name: id.optional() }).strict(),
  z.object({ type: z.literal('new_template'), ...position }).strict(),
  z.object({ type: z.literal('duplicate_template'), templateId: id }).strict(),
  z.object({ type: z.literal('copy_template'), templateId: id }).strict(),
  z.object({ type: z.literal('paste_template'), ...position }).strict(),
  z.object({ type: z.literal('remove_template'), templateId: id }).strict(),
  z.object({ type: z.literal('undo_remove') }).strict(),
  z.object({ type: z.literal('activate_template'), templateId: id }).strict(),
  z.object({ type: z.literal('rename_template'), templateId: id, name: id }).strict(),
  z.object({ type: z.literal('rename_set'), name: id }).strict(),
  z
    .object({
      type: z.literal('reorder_template'),
      templateId: id,
      targetTemplateId: id,
      side: z.enum(['before', 'after']),
    })
    .strict(),
  z.object({ type: z.literal('set_inheritance'), templateId: id, inherit: z.boolean() }).strict(),
  z
    .object({
      type: z.literal('set_defaults'),
      patch: z
        .object({
          width: z.number().int().min(1).max(32768).optional(),
          height: z.number().int().min(1).max(32768).optional(),
          frameRate: z.number().positive().max(240).optional(),
          backgroundColor: id.optional(),
          supportsRealTime: z.boolean().optional(),
          supportsNonRealTime: z.boolean().optional(),
          updateTransitionFrames: z.number().int().nonnegative().optional(),
          updateInterruption: z.enum(['queue', 'replace']).optional(),
          layout: layout.optional(),
        })
        .strict(),
      inheritance: z.record(z.string(), z.boolean()).optional(),
    })
    .strict(),
  z.object({ type: z.literal('set_control_value'), controlId: id, value: z.unknown() }).strict(),
  z
    .object({
      type: z.literal('bind_control'),
      controlId: id,
      templateId: id,
      compositionId: id,
      fieldId: id.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal('bind_asset'),
      slotId: id,
      templateId: id,
      compositionId: id,
      templateAssetId: id.nullable(),
    })
    .strict(),
  z
    .object({ type: z.literal('set_asset_slot_source'), slotId: id, assetId: id.nullable() })
    .strict(),
]);
