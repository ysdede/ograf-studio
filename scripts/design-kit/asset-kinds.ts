import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import ts from 'typescript';

/** Read the native MCP import mapping; do not maintain another extension/type catalog. */
function nativeImportMimes() {
  const filename = resolve(import.meta.dirname, '../../packages/agent-tools/src/toolRecords.ts');
  const source = ts.createSourceFile(
    filename,
    readFileSync(filename, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText(source) !== 'IMPORT_MIME_BY_EXTENSION') continue;
      if (!declaration.initializer || !ts.isObjectLiteralExpression(declaration.initializer))
        throw new Error(
          'Native import MIME mapping changed shape; review asset intent classification.',
        );
      const entries = declaration.initializer.properties.map((property) => {
        if (
          !ts.isPropertyAssignment(property) ||
          !ts.isStringLiteral(property.name) ||
          !ts.isStringLiteral(property.initializer)
        )
          throw new Error(
            'Native import MIME mapping contains an unsupported entry; review asset intent classification.',
          );
        return [property.name.text, property.initializer.text] as const;
      });
      if (!entries.length) throw new Error('Native import MIME mapping is empty.');
      return new Map(entries);
    }
  }
  throw new Error('Native import MIME mapping was not found; review asset intent classification.');
}
const importMimes = nativeImportMimes();

export function assetIntentKindForPath(
  filename: string,
): 'font' | 'image' | 'media' | 'attachment' {
  const mime = importMimes.get(extname(filename).toLowerCase());
  if (mime?.startsWith('font/')) return 'font';
  if (mime?.startsWith('image/')) return 'image';
  if (mime?.startsWith('audio/') || mime?.startsWith('video/')) return 'media';
  return 'attachment';
}
