import { readFile, writeFile, mkdir, copyFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const targetIndex = args.indexOf('--devtool');
if (targetIndex < 0 || !args[targetIndex + 1]) {
  throw new Error('Usage: node scripts/configureDevtoolConditionalForms.mjs --devtool <checkout>');
}
const root = resolve(args[targetIndex + 1]);
const packageJson = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
if (packageJson.name !== 'ograf-devtool')
  throw new Error('Target is not an OGraf Devtool checkout.');
const componentPath = join(root, 'client/src/components/GraphicAction.jsx');
const helperPath = join(root, 'client/src/lib/GDD/conditionalActionSchema.js');
const sourcePath = fileURLToPath(
  new URL('./integrations/ograf-devtool/conditionalActionSchema.js', import.meta.url),
);
const marker = '// OGraf Studio conditional action form integration';
const original = await readFile(componentPath, 'utf8');
const newline = original.includes('\r\n') ? '\r\n' : '\n';
let updated = original.replaceAll('\r\n', '\n');
if (!updated.includes(marker)) {
  const replacements = [
    [
      "import { getDefaultDataFromSchema } from 'ograf-form'",
      "import { getDefaultDataFromSchema } from 'ograf-form'\n" +
        marker +
        "\nimport { resolveConditionalActionSchema, normalizeConditionalActionData } from '../lib/GDD/conditionalActionSchema.js'",
    ],
    [
      '\tconst [data, setData] = React.useState(initialData)',
      '\tconst [data, setData] = React.useState(initialData)\n\tconst formSchema = resolveConditionalActionSchema(schema, data)\n\tconst formKey = JSON.stringify(formSchema)',
    ],
    [
      '\t\tsetData(JSON.parse(JSON.stringify(d)))',
      '\t\tsetData(JSON.parse(JSON.stringify(normalizeConditionalActionData(schema, d, data))))',
    ],
    [
      '<OGrafForm schema={schema} data={data} setData={onDataSave} />',
      '<OGrafForm key={formKey} schema={formSchema} data={data} setData={onDataSave} />',
    ],
  ];
  for (const [from, to] of replacements) {
    if (updated.split(from).length !== 2)
      throw new Error('Devtool GraphicAction has changed. Review the integration before applying.');
    updated = updated.replace(from, to);
  }
} else {
  for (const required of [
    'key={formKey}',
    'normalizeConditionalActionData(schema, d, data)',
    'schema={formSchema}',
  ]) {
    if (!updated.includes(required))
      throw new Error('Existing conditional integration differs; review before updating.');
  }
}
const backupDirectory = join(root, '.ograf-studio-integration-backups');
await mkdir(backupDirectory, { recursive: true });
const hash = createHash('sha256').update(original).digest('hex').slice(0, 16);
const backupPath = join(backupDirectory, `GraphicAction-${hash}.jsx`);
try {
  await access(backupPath);
} catch {
  await writeFile(backupPath, original);
}
await copyFile(sourcePath, helperPath);
await writeFile(componentPath, updated.replaceAll('\n', newline));
if (args.includes('--refresh-client')) {
  // Upstream emits a stable index.js filename with a long cache lifetime.
  const htmlPath = join(root, 'client/dist/index.html');
  const html = await readFile(htmlPath, 'utf8');
  const entry = /src="\/index\.js(?:\?[^" ]*)?"/;
  if (!entry.test(html)) throw new Error('Devtool build entry changed; review cache refresh.');
  const bundle = await readFile(join(root, 'client/dist/index.js'));
  const version = createHash('sha256').update(bundle).digest('hex').slice(0, 16);
  await writeFile(htmlPath, html.replace(entry, `src="/index.js?ografStudioForms=${version}"`));
}
console.log(
  JSON.stringify(
    {
      checkout: root,
      componentPath,
      helperPath,
      backupPath,
      refreshedClient: args.includes('--refresh-client'),
      rebuildClient: !args.includes('--refresh-client'),
    },
    null,
    2,
  ),
);
