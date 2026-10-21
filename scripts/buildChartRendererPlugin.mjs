import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { createRendererPluginSnapshot } from '../packages/scene-model/src/rendererPlugins.ts';
import { assertRendererPluginModule } from '../packages/scene-model/src/rendererPluginModule.ts';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const fromRoot = (path) => resolve(repositoryRoot, path);
const providerPackage = JSON.parse(
  await readFile(fromRoot('plugins/chartjs/package.json'), 'utf8'),
);
const version = process.env.OGRAF_CHART_PLUGIN_VERSION ?? providerPackage.version;
const library = JSON.parse(await readFile(fromRoot('node_modules/chart.js/package.json'), 'utf8'));
const built = await Bun.build({
  entrypoints: [fromRoot('plugins/chartjs/src/entry.ts')],
  target: 'browser',
  format: 'esm',
  minify: true,
});
if (!built.success) throw new Error(built.logs.join('\n'));
const source = await built.outputs[0].text();
await assertRendererPluginModule(source);
const licenseText = [
  'OGraf Studio renderer adapter:\n' + (await readFile(fromRoot('LICENSE'), 'utf8')),
  'Chart.js:\n' + (await readFile(fromRoot('node_modules/chart.js/LICENSE.md'), 'utf8')),
  '@kurkle/color:\n' + (await readFile(fromRoot('node_modules/@kurkle/color/LICENSE.md'), 'utf8')),
].join('\n\n');
const snapshot = createRendererPluginSnapshot({
  manifest: {
    schemaVersion: 1,
    apiVersion: 1,
    kind: 'chart',
    id: 'ograf.chartjs',
    version,
    name: 'Chart.js renderer',
    author: 'Zero Density',
    description: 'Chart.js adapter sampled from the OGraf frame clock.',
    library: {
      name: 'Chart.js',
      version: library.version,
      license: library.license,
      author: 'Chart.js contributors',
      homepage: 'https://www.chartjs.org',
    },
    license: 'AGPL-3.0-only',
    presets: [
      'bar',
      'horizontal-bar',
      'stacked-bar',
      'line',
      'area',
      'pie',
      'doughnut',
      'radar',
      'polar-area',
    ],
    chartFeatures: [
      'presentation-v1',
      'canonical-data-v1',
      'morph-update-v1',
      'mark-paint-v1',
      'mark-animation-v1',
    ],
  },
  source,
  licenseText,
});
const zip = new JSZip();
zip.file('manifest.json', JSON.stringify(snapshot.manifest, null, 2));
zip.file('renderer.js', snapshot.source);
zip.file('LICENSE.txt', snapshot.licenseText);
const path = fromRoot(
  process.env.OGRAF_CHART_PLUGIN_OUTFILE ||
    `release/plugins/ograf-chartjs-${version}.ogsplugin.zip`,
);
if (!path.toLowerCase().endsWith('.ogsplugin.zip'))
  throw new Error('Plugin bundle output must use the .ogsplugin.zip suffix.');
await mkdir(dirname(path), { recursive: true });
await writeFile(path, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log(
  JSON.stringify({
    path,
    providerVersion: version,
    libraryVersion: library.version,
    sha256: snapshot.sha256,
  }),
);
