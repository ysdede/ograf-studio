import fs from 'node:fs';
const SDK = 'file:///<work>/studio/node_modules/@modelcontextprotocol/sdk/dist/esm/client/';
export async function mcpClient(port) {
  const { Client } = await import(SDK + 'index.js'); const { StreamableHTTPClientTransport } = await import(SDK + 'streamableHttp.js');
  const c = new Client({ name: 'bench', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 900000, resetTimeoutOnProgress: true }); const t = (r.content || []).map(x => x.type === 'text' ? x.text : `[${x.type}]`).join('\n'); let j = r.structuredContent; if (!j) { try { j = JSON.parse(t); } catch { } } return { err: !!r.isError, j, t, images: (r.content || []).filter(x => x.type === 'image') }; };
  return { c, call };
}
export const ROOT = '<work>';
export async function session(port, sid = 'editor') {
  const { c, call } = await mcpClient(port);
  const rev = async () => (await call('ograf_get_project', { sessionId: sid, include: ['shaders'] })).j.revision;
  const proj = async (include = ['layers'], extra = {}) => (await call('ograf_get_project', { sessionId: sid, include, ...extra })).j;
  const ops = async (operations, label = '') => {
    const r = await call('ograf_apply_operations', { sessionId: sid, expectedRevision: await rev(), mode: 'apply', operations });
    if (r.err || r.j?.ok === false || r.j?.status === 'rejected') { console.log('OPS FAIL', label, r.t.slice(0, 1800)); throw new Error('ops failed ' + label); }
    return r.j;
  };
  return { c, call, rev, proj, ops, sid };
}
