// usage: node open-set.mjs <edgePort> <file.ogs>  -- opens a set/ogs in the Studio editor tab via File > Open (fake picker)
import fs from 'node:fs'; import { attach } from './cdp.mjs';
const [port, file] = process.argv.slice(2);
const tab = await attach(port, ':52');
const b64 = fs.readFileSync(file).toString('base64'); const name = file.split(/[\\/]/).pop();
await tab.ev(`(() => { const b = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0)); window.confirm = () => true;
 window.showOpenFilePicker = async () => [{ name: ${JSON.stringify(name)}, getFile: async () => new File([b], ${JSON.stringify(name)}), kind: 'file' }]; })()`);
const click = (txt) => tab.ev(`(() => { const e = [...document.querySelectorAll('button,[role=menuitem],[role=button]')].find(x => x.textContent.trim().replace(/…|\\.\\.\\./,'') === ${JSON.stringify(txt)} || x.textContent.trim().startsWith(${JSON.stringify(txt)})); if (!e) return 'missing ' + ${JSON.stringify(txt)}; e.click(); return 'clicked ' + e.textContent.trim().slice(0,40); })()`);
console.log(await click('File')); await new Promise(r => setTimeout(r, 400));
console.log(await tab.ev(`[...document.querySelectorAll('[role=menuitem],button')].map(x=>x.textContent.trim()).filter(t=>/^Open|^Save|^New/.test(t)).join(' | ')`));
console.log(await click('Open')); await new Promise(r => setTimeout(r, 2500));
await tab.shot(file.replace(/\.[^.]+$/, '') + '-opened.png');
process.exit(0);
