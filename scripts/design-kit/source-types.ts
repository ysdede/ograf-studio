import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

export async function sourceTypes(root: string) {
  const paths = [
    'packages/scene-model/src/types.ts',
    'packages/ograf-types/src/descriptor.ts',
    'packages/authoring-core/src/types.ts',
  ];
  const declarations: any[] = [];
  const elementKeys: Record<string, string[]> = {};
  const elementFields: Record<string, unknown[]> = {};
  for (const file of paths) {
    const source = ts.createSourceFile(
      file,
      await fs.readFile(path.join(root, file), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    for (const statement of source.statements) {
      if (!ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) continue;
      const { line } = source.getLineAndCharacterOfPosition(statement.getStart(source));
      declarations.push({
        file,
        line: line + 1,
        name: statement.name.text,
        declaration: statement.getFullText(source).trim(),
      });
      if (file.endsWith('scene-model/src/types.ts') && ts.isInterfaceDeclaration(statement)) {
        const type = statement.members.find(
          (x) => ts.isPropertySignature(x) && x.name.getText(source) === 'type',
        ) as ts.PropertySignature | undefined;
        if (
          type?.type &&
          ts.isLiteralTypeNode(type.type) &&
          ts.isStringLiteral(type.type.literal)
        ) {
          elementFields[type.type.literal.text] = statement.members
            .filter(ts.isPropertySignature)
            .map((member) => ({
              name: member.name.getText(source),
              optional: !!member.questionToken,
              type: member.type?.getText(source) ?? 'unknown',
              comment: member
                .getFullText(source)
                .slice(0, member.getStart(source) - member.getFullStart())
                .trim(),
              source: file,
              line: source.getLineAndCharacterOfPosition(member.getStart(source)).line + 1,
            }));
          elementKeys[type.type.literal.text] = statement.members
            .filter(ts.isPropertySignature)
            .map((x) => x.name.getText(source));
        }
      }
    }
  }
  return { declarations, elementKeys, elementFields };
}

export function checkElementKeys(
  operations: any[],
  composition: any,
  keys: Record<string, string[]>,
) {
  const layers = composition.layers.map((x: any) => ({
    id: x.id,
    name: x.name,
    kind: x.element.type,
  }));
  const inputs: { name: string; kind: string; properties: Record<string, unknown> }[] = [];
  for (const operation of operations) {
    if (operation.type === 'add_layer')
      layers.push({ id: operation.id, name: operation.name, kind: operation.kind });
    if (!['add_layer', 'update_element'].includes(operation.type)) continue;
    const layer =
      operation.type === 'add_layer'
        ? layers.at(-1)
        : layers.find((x: any) =>
            operation.layerId ? x.id === operation.layerId : x.name === operation.layerName,
          );
    if (!layer) continue; // The canonical MCP resolver will reject an absent/ambiguous selector.
    const properties = operation.element ?? operation.patch ?? {};
    if (properties.type !== undefined && properties.type !== layer.kind)
      throw new Error(`Element type cannot be changed by a property patch: ${layer.name}`);
    for (const property of Object.keys(properties))
      if (!keys[layer.kind]?.includes(property))
        throw new Error(`Unsupported ${layer.kind} element property: ${layer.name}.${property}`);
    inputs.push({ name: layer.name, kind: layer.kind, properties });
  }
  return inputs;
}

/** Type-check literal patches against the real Element union; no eval, emit or file mutation. */
export function checkElementValues(root: string, inputs: ReturnType<typeof checkElementKeys>) {
  if (!inputs.length) return;
  for (const input of inputs) {
    if (input.kind !== 'text') continue;
    for (const key of ['fontSize', 'fontWeight'])
      if (key in input.properties) {
        const value = input.properties[key];
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value <= 0 ||
          (key === 'fontWeight' && value > 1000)
        )
          throw new Error(`Invalid numeric ${input.name}.${key}: ${String(value)}`);
      }
  }
  const filename = path.join(root, '.design-kit-element-check.ts');
  const code = [
    "import type { Element, CornerRadii } from './packages/scene-model/src/types';",
    "type Input<K extends Element['type']> = K extends 'rectangle' ? Omit<Partial<Extract<Element, {type: K}>>, 'borderRadius'> & {borderRadius?: number | Partial<CornerRadii>} : Partial<Extract<Element, {type: K}>>;",
    ...inputs.map(
      (input, i) =>
        `const item${i} = ${JSON.stringify(input.properties)} satisfies Input<${JSON.stringify(input.kind)}>;`,
    ),
  ].join('\n');
  const options: ts.CompilerOptions = {
    noEmit: true,
    strict: true,
    skipLibCheck: true,
    types: [],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const host = ts.createCompilerHost(options);
  const getSource = host.getSourceFile.bind(host);
  host.getSourceFile = (file, languageVersion, onError, shouldCreate) =>
    path.resolve(file) === filename
      ? ts.createSourceFile(file, code, languageVersion, true)
      : getSource(file, languageVersion, onError, shouldCreate);
  const program = ts.createProgram([filename], options, host);
  const errors = ts
    .getPreEmitDiagnostics(program)
    .filter((x) => x.category === ts.DiagnosticCategory.Error);
  if (errors.length)
    throw new Error(
      `Native element type mismatch: ${errors
        .map((error) => {
          const line =
            error.file && error.start !== undefined
              ? error.file.getLineAndCharacterOfPosition(error.start).line
              : -1;
          const owner = line >= 2 ? inputs[line - 2]?.name : 'type contract';
          return `${owner}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`;
        })
        .join('; ')}`,
    );
}
