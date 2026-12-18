// usage: node build.mjs <mcpPort> <design> <outDir> <A|B>
//   A: reset, build the design, validate, save A.   B: open the saved A, add the shader layer and the shader fill (addB), validate, save B.
import { session } from './lib.mjs'; import { validate, save } from './common.mjs'; import fs from 'node:fs';
const [port, d, outDir, which] = process.argv.slice(2); const s = await session(+port); const m = await import(`./${d}.mjs`); fs.mkdirSync(outDir, { recursive: true });
if (which === 'A') { await m.buildA(s); console.log('A validate', JSON.stringify(await validate(s))); console.log('save A', await save(s, `${outDir}/${m.FILE}-A.ogs`)); }
else { const o = await s.call('ograf_open_project', { sessionId: s.sid, path: `${outDir}/${m.FILE}-A.ogs` }); if (o.err) throw new Error(o.t.slice(0, 300)); await new Promise(r => setTimeout(r, 6000)); await m.addB(s); console.log('B validate', JSON.stringify(await validate(s))); console.log('save B', await save(s, `${outDir}/${m.FILE}-B.ogs`)); }
process.exit(0);
