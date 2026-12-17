// CDP UI helpers: real mouse clicks on elements found by a JS predicate, screenshots.
import { attach } from './cdp.mjs';
export const wait = (ms) => new Promise(r => setTimeout(r, ms));
export async function ui(port) {
  const tab = await attach(port, ':52');
  const rect = async (js) => tab.ev(`(() => { const e = (${js}); if (!e) return null; e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, t: (e.textContent||'').trim().slice(0,40) }; })()`);
  const mouse = async (type, x, y, extra = {}) => tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const click = async (js, opts = {}) => { const r = await rect(js); if (!r) throw new Error('no element: ' + js.slice(0, 100)); await mouse('mouseMoved', r.x, r.y); await mouse('mousePressed', r.x, r.y, opts); await mouse('mouseReleased', r.x, r.y, opts); await wait(opts.wait ?? 400); return r; };
  const dbl = async (js) => { const r = await rect(js); await mouse('mouseMoved', r.x, r.y); await mouse('mousePressed', r.x, r.y, { clickCount: 1 }); await mouse('mouseReleased', r.x, r.y, { clickCount: 1 }); await mouse('mousePressed', r.x, r.y, { clickCount: 2 }); await mouse('mouseReleased', r.x, r.y, { clickCount: 2 }); await wait(400); };
  const key = async (k, code = k, vk) => { await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
  const typeInto = async (js, text) => { await click(js); await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 }); await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 }); await tab.send('Input.insertText', { text }); await key('Enter', 'Enter', 13); await wait(500); };
  return { tab, rect, click, dbl, key, typeInto, shot: (f) => tab.shot(f) };
}
