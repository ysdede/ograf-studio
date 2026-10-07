import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { createAnimationPresetPluginSnapshot } from '../packages/scene-model/src/animationPresetPlugins.ts';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const sourceDirectory = resolve(repositoryRoot, process.argv[2] || 'plugins/broadcast-motion');
const snapshot = createAnimationPresetPluginSnapshot({
  manifest: JSON.parse(await readFile(resolve(sourceDirectory, 'manifest.json'), 'utf8')),
  presets: JSON.parse(await readFile(resolve(sourceDirectory, 'presets.json'), 'utf8')),
  licenseText: await readFile(resolve(sourceDirectory, 'LICENSE.txt'), 'utf8'),
});
const path = resolve(
  repositoryRoot,
  'release/plugins',
  `${snapshot.manifest.id}-${snapshot.manifest.version}.ogsplugin.zip`,
);
const zip = new JSZip();
zip.file('manifest.json', JSON.stringify(snapshot.manifest, null, 2));
zip.file('presets.json', JSON.stringify(snapshot.presets, null, 2));
zip.file('LICENSE.txt', snapshot.licenseText);
await mkdir(dirname(path), { recursive: true });
await writeFile(path, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log(
  JSON.stringify({
    path,
    kind: snapshot.manifest.kind,
    version: snapshot.manifest.version,
    presets: snapshot.presets.map((preset) => preset.id),
    sha256: snapshot.sha256,
  }),
);
