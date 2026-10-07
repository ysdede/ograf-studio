import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { createShaderPackPluginSnapshot } from '../packages/scene-model/src/shaderPackPlugins.ts';
import { numberedShaderPackPreset } from './shaderPackSourcePresets.ts';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const directory = resolve(repositoryRoot, process.argv[2] || 'plugins/zd-news-shaders');
const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
const licenseText = await readFile(resolve(directory, 'LICENSE.txt'), 'utf8');
let shaders;
try {
  shaders = JSON.parse(await readFile(resolve(directory, 'shaders.json'), 'utf8'));
} catch (cause) {
  if (cause.code !== 'ENOENT') throw cause;
  const files = (await readdir(resolve(directory, 'src')))
    .filter((name) => /^\d{2}-.*\.glsl$/.test(name))
    .sort();
  if (!files.length) throw new Error('Provide shaders.json or numbered GLSL files in src/.');
  shaders = await Promise.all(
    files.map(async (file) => {
      const fragmentSource = await readFile(resolve(directory, 'src', file), 'utf8');
      return numberedShaderPackPreset(file, fragmentSource, manifest.license);
    }),
  );
}
const snapshot = createShaderPackPluginSnapshot({ manifest, shaders, licenseText });
const zip = new JSZip();
zip.file('manifest.json', JSON.stringify(snapshot.manifest, null, 2));
zip.file('shaders.json', JSON.stringify(snapshot.shaders, null, 2));
zip.file('LICENSE.txt', snapshot.licenseText);
const path = resolve(
  repositoryRoot,
  'release/plugins',
  `${snapshot.manifest.id}-${snapshot.manifest.version}.ogsplugin.zip`,
);
await mkdir(dirname(path), { recursive: true });
await writeFile(path, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log(
  JSON.stringify({
    path,
    version: snapshot.manifest.version,
    shaders: snapshot.shaders.length,
    sha256: snapshot.sha256,
  }),
);
