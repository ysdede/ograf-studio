// Reproduces: "set child edits are lost when an agent batch changes the project id".
// Precondition: fixture-set-child-edits.ogs is open in the visible Studio (File > Open) and the MCP server is running.
// usage (from the Studio checkout so the SDK resolves): node repro-set-child-edits.mjs [mcp-url]
import { Client } from 'file:///<work>/studio/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StreamableHTTPClientTransport } from 'file:///<work>/studio/node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js';
const c = new Client({ name: 'repro', version: '1' });
await c.connect(new StreamableHTTPClientTransport(new URL(process.argv[2] || 'http://127.0.0.1:4318/mcp')));
const call = async (name, args) => { const r = await c.callTool({ name, arguments: args }); return { err: r.isError, j: r.structuredContent ?? (() => { try { return JSON.parse(r.content[0].text); } catch { return null; } })(), t: r.content?.[0]?.text ?? '' }; };
const getSet = async (extra = {}) => (await call('ograf_get_template_set', extra)).j;
const proj = async () => (await call('ograf_get_project', { sessionId: 'editor', include: ['layers', 'elements'] })).j;
const live = async () => { const p = await proj(); const l = p.project.compositions[0].layers.find(x => x.name === 'Title child'); return { revision: p.revision, projectId: p.project.id, fontSize: l.element.fontSize }; };
const stored = async (tid) => { const t = (await getSet({ includeProjects: true, templateIds: [tid] })).templateSet.templates.find(x => x.id === tid); const comp = t.project?.compositions?.[0]; return { setProjectId: t.projectId, storedFontSize: comp?.layers?.find(x => x.name === 'Title child')?.element?.fontSize }; };
const activate = async (id) => { const ts = await getSet(); return call('ograf_update_template_set', { expectedRevision: ts.revision, operation: { type: 'activate_template', templateId: id } }); };
let ts = await getSet();
const t1 = ts.templateSet.templates.find(t => t.name === 'Lower third').id, t2 = ts.templateSet.templates.find(t => t.name === 'Studio bug').id;
if (ts.activeTemplateId !== t1) await activate(t1);
const start = await live(); const newSize = start.fontSize === 72 ? 80 : 72;
console.log('0 start                 ', JSON.stringify(start), JSON.stringify(await stored(t1)));
// 1) agent batch that changes the project id of the active set child
let p = await proj(); const comp = p.project.mainCompositionId; const lid = p.project.compositions[0].layers.find(x => x.name === 'Title child').id;
let r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ type: 'set_project_metadata', id: 'lower-third-' + Date.now().toString(36) }] });
console.log('1 id-change batch       ', r.err ? r.t.slice(0, 300) : 'ok rev ' + r.j.revision, JSON.stringify(await live()));
// 2) edit the set child (a child layer inside the Title block group)
p = await proj();
r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ type: 'update_element', compositionId: comp, layerId: lid, patch: { fontSize: newSize } }] });
console.log('2 child edit fontSize=' + newSize, r.err ? r.t.slice(0, 300) : 'ok', JSON.stringify(await live()), JSON.stringify(await stored(t1)));
// 3) leave the child and come back (the same would happen on save)
await activate(t2); await activate(t1);
const end = await live();
console.log('3 after switch away/back ', JSON.stringify(end), JSON.stringify(await stored(t1)));
console.log(end.fontSize === newSize ? 'PASS: set child edit survived' : 'FAIL: set child edit lost (fontSize ' + end.fontSize + ' != ' + newSize + ')');
process.exit(0);
