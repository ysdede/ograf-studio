// usage: node start-build.mjs <build-id>   |   node start-build.mjs stop <build-id>   |   node start-build.mjs list
// Starts the MCP server and the editor of one test build. Open http://localhost:<editorPort> in Edge or Chrome;
// the editor connects to its own MCP server (http://127.0.0.1:<mcpPort>/mcp). Designs are in ./designs (File > Open).
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const { builds } = JSON.parse(fs.readFileSync(path.join(here, 'builds.json'), 'utf8'));
let [a, b] = process.argv.slice(2);
if (a === 'list' || !a) { for (const x of builds) console.log(x.id.padEnd(26), `editor :${x.editorPort}`, `mcp :${x.mcpPort}`, ' ', x.title); process.exit(0); }
const stopping = a === 'stop'; const id = stopping ? b : a;
const build = builds.find((x) => x.id === id);
if (!build) { console.error('unknown build', id); process.exit(1); }
const workspace = path.join(here, 'workspaces', build.id), logs = path.join(here, 'logs');
fs.mkdirSync(workspace, { recursive: true }); fs.mkdirSync(logs, { recursive: true });
const pidFile = path.join(logs, `${build.id}.pids.json`);
if (stopping) {
  const p = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
  for (const [k, pid] of Object.entries(p)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); console.log('stopped', k, pid); } catch { console.log('already gone', k, pid); } }
  process.exit(0);
}
const go = (label, command, args, cwd, env) => {
  const out = fs.openSync(path.join(logs, `${build.id}.${label}.log`), 'w');
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', out, out], windowsHide: true, shell: true });
  child.unref(); return child.pid;
};
const pids = {
  mcp: go('mcp', 'npm', ['run', 'start', '--workspace', '@ograf-editor/mcp-server'], build.worktree, { OGRAF_MCP_PORT: String(build.mcpPort), OGRAF_WORKSPACE_ROOT: workspace }),
  editor: go('editor', 'npx', ['vite', '--port', String(build.editorPort), '--strictPort'], path.join(build.worktree, 'apps/editor'), { VITE_OGRAF_AGENT_BRIDGE_URL: `ws://127.0.0.1:${build.mcpPort}/editor` }),
};
fs.writeFileSync(pidFile, JSON.stringify(pids));
console.log(`${build.title}\n  ${build.ref}\n  editor  http://localhost:${build.editorPort}\n  mcp     http://127.0.0.1:${build.mcpPort}/mcp\n  stop    node start-build.mjs stop ${build.id}`);
