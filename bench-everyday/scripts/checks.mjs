import fs from 'node:fs'; const R = '<work>/out/bench-everyday/stacks';
for (const b of ['base', 'shader', 'forkdev']) { const d = `${R}/${b}/workspace/exports-${b}`; if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d).filter(x => x.endsWith('-check.json')).sort()) { const j = JSON.parse(fs.readFileSync(`${d}/${f}`, 'utf8')); console.log(b.padEnd(8), j.name.padEnd(24), 'direct-shaders-attr', j.directShaders, '| validate', j.validate?.valid, '| certify', j.certification?.valid, '| html', (j.htmlBytes / 1e6).toFixed(2) + 'MB'); } }
