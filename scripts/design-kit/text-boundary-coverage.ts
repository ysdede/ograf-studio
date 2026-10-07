import { fieldDefinitionAtPath, type Composition } from '../../packages/scene-model/src/index';
import type { DataJSONSchema, JSONSchemaProperty } from '../../packages/codegen/src/index';

export interface BoundaryCoverageCase {
  name: string;
  payload: Record<string, unknown>;
  /** Result of validating this complete payload against the compiled native schema. */
  schemaValid: boolean;
}

export interface TextBoundaryLeafCoverage {
  layerId: string;
  layerName: string;
  fieldId: string;
  fieldKey: string;
  sourcePath: string[];
  schemaPath: string;
  maxLength: number | null;
  pattern: string | null;
  arrayItem: boolean;
  runtimeSelection: 'not-evaluated' | 'not-applicable';
  coverage:
    | 'covered'
    | 'missing-maxLength'
    | 'missing-valid-maximum-case'
    | 'unresolved-array-item'
    | 'unresolved-binding-path'
    | 'non-string-source'
    | 'not-applicable-non-text';
  validMaximumCases: Array<{ name: string; itemIndex?: number; codePointLength: number }>;
  detail: string;
}

export interface TextBoundaryCoverageReport {
  status: 'covered' | 'pending' | 'not-applicable';
  scope: string;
  unit: 'Unicode code points (Array.from(value).length)';
  boundTextLeafCount: number;
  boundContentBindingCount: number;
  coveredCount: number;
  pendingCount: number;
  notApplicableCount: number;
  runtimeSelectionPendingCount: number;
  leaves: TextBoundaryLeafCoverage[];
  issues: string[];
  runtimeReviewIssues: string[];
}

type SchemaNode = Omit<JSONSchemaProperty, 'title'> & { title?: string };

function schemaPropertyAtPath(root: SchemaNode | undefined, path: string[]) {
  let current = root;
  for (const segment of path) {
    if (!current || current.type !== 'object') return undefined;
    current = current.properties?.[segment];
  }
  return current;
}

function atObjectPath(value: unknown, path: string[]): unknown {
  let current = value;
  for (const segment of path) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function escapedPointer(value: string): string {
  return value.replace(/~/g, '~0').replace(/\//g, '~1');
}

/**
 * Audits only schema boundary coverage. It reads actual Composition bindings and the compiled
 * GDD/JSON Schema, then checks named complete data cases. It makes no text-fit/browser claim.
 */
export function inspectTextBoundaryCoverage(
  composition: Composition,
  compiledSchema: DataJSONSchema,
  cases: BoundaryCoverageCase[],
): TextBoundaryCoverageReport {
  const leaves: TextBoundaryLeafCoverage[] = [];
  const fieldsById = new Map(composition.dataFields.map((field) => [field.id, field]));

  for (const layer of composition.layers) {
    if (layer.element.type !== 'text') continue;
    const bindings = layer.bindings.filter((binding) => binding.targetProperty === 'content');
    for (const binding of bindings) {
      const field = fieldsById.get(binding.fieldId);
      const sourcePath = binding.sourcePath ?? [];
      if (!field) {
        leaves.push({
          layerId: layer.id,
          layerName: layer.name,
          fieldId: binding.fieldId,
          fieldKey: '',
          sourcePath,
          schemaPath: '',
          maxLength: null,
          pattern: null,
          arrayItem: false,
          runtimeSelection: 'not-applicable',
          coverage: 'unresolved-binding-path',
          validMaximumCases: [],
          detail: 'Native content binding refers to a missing field ID.',
        });
        continue;
      }

      const collectionOwners = composition.runtimeCollections.filter((item) =>
        item.prototypeLayerIds.includes(layer.id),
      );
      const arraySource = field.type === 'array';
      const arrayItem = arraySource;
      const collection = collectionOwners.length === 1 ? collectionOwners[0] : undefined;
      const ownershipValid =
        !arraySource || (collectionOwners.length === 1 && collection?.fieldId === field.id);
      const nativeLeaf = fieldDefinitionAtPath(field, sourcePath, { fromArrayItem: arrayItem });
      const schemaRoot = compiledSchema.properties[field.key];
      const itemSchema = arrayItem && schemaRoot?.type === 'array' ? schemaRoot.items : schemaRoot;
      const schemaLeaf = schemaPropertyAtPath(itemSchema, sourcePath);
      const pointer = `/${escapedPointer(field.key)}${arrayItem ? '/items' : ''}${sourcePath.length ? `/${sourcePath.map(escapedPointer).join('/')}` : ''}`;
      const base = {
        layerId: layer.id,
        layerName: layer.name,
        fieldId: field.id,
        fieldKey: field.key,
        sourcePath,
        schemaPath: pointer,
        arrayItem,
        runtimeSelection: arraySource ? ('not-evaluated' as const) : ('not-applicable' as const),
        validMaximumCases: [] as Array<{
          name: string;
          itemIndex?: number;
          codePointLength: number;
        }>,
      };

      if (
        arraySource &&
        (!ownershipValid ||
          field.items?.type !== 'object' ||
          schemaRoot?.type !== 'array' ||
          itemSchema?.type !== 'object')
      ) {
        leaves.push({
          ...base,
          maxLength: schemaLeaf?.maxLength ?? null,
          pattern: schemaLeaf?.pattern ?? null,
          coverage: 'unresolved-array-item',
          detail: !ownershipValid
            ? `Array prototype ownership is unresolved: expected exactly one collection whose fieldId is ${field.id}; found ${collectionOwners.length}${collection ? ` with fieldId ${collection.fieldId}` : ''}.`
            : 'Array item/native/compiled schema mapping is malformed or is not an object item.',
        });
        continue;
      }

      if (!nativeLeaf || !schemaLeaf) {
        leaves.push({
          ...base,
          maxLength: schemaLeaf?.maxLength ?? null,
          pattern: schemaLeaf?.pattern ?? null,
          coverage: arraySource ? 'unresolved-array-item' : 'unresolved-binding-path',
          detail: arraySource
            ? 'Array item boundary is dynamic and could not be resolved to one item schema path.'
            : 'Native sourcePath does not resolve to a compiled schema leaf.',
        });
        continue;
      }
      if (nativeLeaf.type !== 'text' && nativeLeaf.type !== 'textarea') {
        leaves.push({
          ...base,
          maxLength: schemaLeaf.maxLength ?? null,
          pattern: schemaLeaf.pattern ?? null,
          coverage: 'not-applicable-non-text',
          detail: `Native ${nativeLeaf.type} source is outside this string-length audit; numeric, boolean, select/enum, and other data boundaries are not claimed passed here.`,
        });
        continue;
      }
      if (schemaLeaf.type !== 'string') {
        leaves.push({
          ...base,
          maxLength: schemaLeaf.maxLength ?? null,
          pattern: schemaLeaf.pattern ?? null,
          coverage: arraySource ? 'unresolved-array-item' : 'non-string-source',
          detail: arraySource
            ? 'Array item text source is dynamic and its compiled schema leaf is not a string; runtime review remains required.'
            : 'Native text/textarea source does not resolve to a compiled string leaf.',
        });
        continue;
      }

      const maxLength = schemaLeaf.maxLength ?? null;
      if (maxLength === null) {
        leaves.push({
          ...base,
          maxLength,
          pattern: schemaLeaf.pattern ?? null,
          coverage: arraySource ? 'unresolved-array-item' : 'missing-maxLength',
          detail: arraySource
            ? 'Array item text has no declared maxLength and remains dynamic.'
            : 'Bound text leaf has no finite maxLength in the compiled schema.',
        });
        continue;
      }

      for (const test of cases) {
        if (!test.schemaValid) continue;
        const rootValue = test.payload[field.key];
        if (arrayItem) {
          if (!Array.isArray(rootValue)) continue;
          rootValue.forEach((item, itemIndex) => {
            const value = atObjectPath(item, sourcePath);
            if (typeof value === 'string' && Array.from(value).length === maxLength)
              base.validMaximumCases.push({
                name: test.name,
                itemIndex,
                codePointLength: maxLength,
              });
          });
        } else {
          const value = atObjectPath(rootValue, sourcePath);
          if (typeof value === 'string' && Array.from(value).length === maxLength)
            base.validMaximumCases.push({ name: test.name, codePointLength: maxLength });
        }
      }

      if (arraySource) {
        leaves.push({
          ...base,
          maxLength,
          pattern: schemaLeaf.pattern ?? null,
          coverage: base.validMaximumCases.length ? 'covered' : 'missing-valid-maximum-case',
          detail: base.validMaximumCases.length
            ? 'A complete schema-valid payload supplies this exact array item leaf at maxLength Unicode code points. Runtime item selection, slot visibility, caller ordering or paging, and rendering are not evaluated.'
            : 'No schema-valid complete data case supplies this exact array item leaf at maxLength Unicode code points.',
        });
      } else {
        leaves.push({
          ...base,
          maxLength,
          pattern: schemaLeaf.pattern ?? null,
          coverage: base.validMaximumCases.length ? 'covered' : 'missing-valid-maximum-case',
          detail: base.validMaximumCases.length
            ? 'A complete payload passed the compiled schema and supplies this exact leaf at its maximum Unicode code-point length.'
            : 'No schema-valid complete data case supplies this exact leaf at maxLength code points.',
        });
      }
    }
  }

  const issues = leaves.flatMap((leaf) => {
    if (leaf.coverage === 'covered' || leaf.coverage === 'not-applicable-non-text') return [];
    const at = `${leaf.layerName} (${leaf.fieldKey}${leaf.sourcePath.length ? `.${leaf.sourcePath.join('.')}` : ''})`;
    if (leaf.coverage === 'missing-maxLength')
      return [`${at}: declare a finite maxLength for the bound text leaf.`];
    if (leaf.coverage === 'missing-valid-maximum-case')
      return [
        `${at}: add a complete schema-valid data case at maxLength ${leaf.maxLength} Unicode code points.`,
      ];
    if (leaf.coverage === 'unresolved-array-item')
      return [`${at}: array-item data boundary is unresolved. ${leaf.detail}`];
    if (leaf.coverage === 'unresolved-binding-path')
      return [`${at}: native content binding does not resolve to a compiled text leaf.`];
    return [`${at}: content binding is not a text/textarea string leaf.`];
  });
  const auditedLeaves = leaves.filter((leaf) => leaf.coverage !== 'not-applicable-non-text');
  const coveredCount = auditedLeaves.filter((leaf) => leaf.coverage === 'covered').length;
  const pendingCount = auditedLeaves.length - coveredCount;
  const arrayTextLeaves = auditedLeaves.filter(
    (leaf) => leaf.arrayItem && leaf.coverage !== 'not-applicable-non-text',
  );
  const runtimeReviewIssues = arrayTextLeaves.map(
    (leaf) =>
      `${leaf.layerName} (${leaf.fieldKey}${leaf.sourcePath.length ? `.${leaf.sourcePath.join('.')}` : ''}): runtime-selected/repeated item slot, any caller ordering or paging, and visible rendering are not evaluated.`,
  );
  return {
    status:
      auditedLeaves.length === 0 ? 'not-applicable' : issues.length === 0 ? 'covered' : 'pending',
    scope:
      'String maxLength data coverage for native text/textarea sources only. Non-text numeric, boolean, select/enum, and other field boundaries are outside this report and are not claimed passed. Array item coverage does not evaluate runtime selection, slot visibility, caller ordering or paging, rendering, or font fit.',
    unit: 'Unicode code points (Array.from(value).length)',
    boundTextLeafCount: auditedLeaves.length,
    boundContentBindingCount: leaves.length,
    coveredCount,
    pendingCount,
    notApplicableCount: leaves.length - auditedLeaves.length,
    runtimeSelectionPendingCount: runtimeReviewIssues.length,
    leaves,
    issues,
    runtimeReviewIssues,
  };
}
