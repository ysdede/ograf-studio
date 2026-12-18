// usage: node stack.mjs start|stop <name> [mcpPort vitePort]   name -> worktree pr-<name> (base, shader, forkdev)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
const ROOT = '<work>';
const [cmd, name, mcp, vite] = process.argv.slice(2);
const dir = `${ROOT}/out/bench-everyday/stacks/${name}`; fs.mkdirSync(`${dir}/workspace`, { recursive: true });
const pidFile = `${dir}/pids.json`;
if (cmd === 'stop') {
  const p = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
  for (const [k, pid] of Object.entries(p.pids)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); console.log('killed', k, pid); } catch { console.log('gone', k, pid); } }
  process.exit(0);
}
const wt = `${ROOT}/pr-${name}`;
const go = (label, command, args, cwd, env) => {
  const out = fs.openSync(`${dir}/${label}.log`, 'w');
  const ch = spawn(command, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', out, out], windowsHide: true, shell: command === 'npm' || command === 'npx' });
  ch.unref(); return ch.pid;
};
const pids = {};
pids.mcp = go('mcp', 'npm', ['run', 'start', '--workspace', '@ograf-editor/mcp-server'], wt, { OGRAF_MCP_PORT: mcp, OGRAF_WORKSPACE_ROOT: `${dir}/workspace` });
pids.vite = go('vite', 'npx', ['vite', '--port', vite, '--strictPort'], `${wt}/apps/editor`, { VITE_OGRAF_AGENT_BRIDGE_URL: `ws://127.0.0.1:${mcp}/editor` });
fs.writeFileSync(pidFile, JSON.stringify({ name, mcp, vite, pids }));
console.log(JSON.stringify(pids));
