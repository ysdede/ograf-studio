import fs from 'node:fs'; const O = '<work>/out/pr-tests/shader-gpu'; const S = JSON.parse(fs.readFileSync(`${O}/summary.json`, 'utf8'));
const sg = (x) => (x >= 0 ? '+' : '') + x;
let md = '';
for (const mode of ['capped', 'uncapped']) {
  md += `\n**${mode === 'capped' ? 'Table A. Display-locked rAF (default flags, 32 Hz)' : 'Table B. Uncapped rAF (`--disable-gpu-vsync --disable-frame-rate-limit`)'}**, mean of 3 rounds (per-run values in brackets):\n\n`;
  md += '| Fixture | Build | Draws / rAF | WebGL ctx | Canvas2D copies / rAF | rAF fps (runs) | Frame mean / p95 ms | Frames over 16.7 ms | Frames over 33 ms (runs) | Main-thread busy | GPU process CPU | GPU util delta over background (runs) |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n';
  for (const r of S[mode]) md += `| ${r.fixture} | \`${r.build}\` | ${r.draws} | ${r.ctx} | ${r.copies} | ${r.fps} (${r.fpsRuns}) | ${r.frameMean} / ${r.p95} | ${r.over16}% | ${r.over33Runs} | ${r.busy}% | ${r.gpuProc}% (${r.gpuProcRuns}) | ${sg(r.utilDelta)} pts (${r.utilDeltaRuns.replace(/\//g, ' / ')}) |\n`;
}
fs.writeFileSync(`${O}/tables.md`, md); console.log(md);
