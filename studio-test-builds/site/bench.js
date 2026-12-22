// Compares one OGraf project exported by two OGraf Studio builds: before/ and after/ the pull request.
// Each take loads the export in a fresh frame at the design's own size, takes it in, waits SETTLE, then records every animation frame
// for WINDOW. One take at a time, ROUNDS rounds, and the order swaps every round.
const SETTLE = 2500, WINDOW = 8000, GAP = 800, ROUNDS = 3;
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { pr, designs } = await (await fetch('designs.json')).json();
$('pr').href = pr;
$('design').replaceChildren(...designs.map((d) => new Option(d.label, d.id)));

const median = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };
function gpu() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'no WebGL 2';
  const e = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/** Counts the shader layers a graphic draws. A layer whose WebGL context is lost draws nothing, which would look like speed. */
function watch(win) {
  const contexts = new Map(), seen = { draws: 0, free: () => { for (const lose of contexts.values()) lose?.loseContext(); contexts.clear(); } };
  const proto = win.WebGL2RenderingContext?.prototype;
  for (const name of proto ? ['drawArrays', 'drawElements'] : []) {
    const draw = proto[name];
    proto[name] = function (...args) {
      if (!contexts.has(this)) contexts.set(this, this.getExtension('WEBGL_lose_context'));
      if (!this.isContextLost()) seen.draws++;
      return draw.apply(this, args);
    };
  }
  return seen;
}

/** Records the frame rate of a window, and the median time from the start of a frame until its scripts, layout and paint are done. */
function record(win, ms, onFrame = () => {}, onLive, seen = { draws: 0 }) {
  return new Promise((done) => {
    const at = [], work = [], ch = new MessageChannel();
    let start = 0, end = 0, first, drawn = 0;
    const live = onLive && setInterval(() => onLive(at, (seen.draws - drawn) / Math.max(1, at.length - 1)), 250);
    // A frame that waited for the previous one starts when that one ended.
    ch.port1.onmessage = () => { const now = performance.now(); work.push(now - Math.max(start, end)); end = now; };
    const tick = (frameStart) => {
      const now = performance.now();
      if (first === undefined) { first = now; drawn = seen.draws; }
      at.push(now);
      start = Math.min(now, frameStart + win.performance.timeOrigin - performance.timeOrigin);
      ch.port2.postMessage(0);
      onFrame(at.length);
      if (now - first < ms) win.requestAnimationFrame(tick);
      else { const last = seen.draws; setTimeout(() => { clearInterval(live); ch.port1.close(); done({ fps: ((at.length - 1) * 1000) / (at.at(-1) - at[0]), work: median(work), layers: (last - drawn) / (at.length - 1) }); }, 50); }
    };
    win.requestAnimationFrame(tick);
  });
}

// The meter in the corner of the stage: the last second of the take in front, drawn four times a second.
const hud = document.createElement('div'), hudName = document.createElement('b'), hudFps = document.createElement('strong'), hudLine = document.createElement('span'), hudGraph = document.createElement('canvas');
hud.id = 'hud'; hudGraph.width = 240; hudGraph.height = 72; hud.append(hudName, hudGraph, hudFps, hudLine);
let series = [], peak = 0;
function meter(build, shaders) {
  hud.className = build; hudName.textContent = build === 'before' ? 'Before' : 'After'; hudFps.textContent = '–'; hudLine.textContent = ''; series = []; hudGraph.getContext('2d').clearRect(0, 0, hudGraph.width, hudGraph.height);
  return (at, layers) => {
    const now = at.at(-1), from = at.findLastIndex((t) => t < now - 1000) + 1, n = at.length - 1 - from;
    if (n < 1) return;
    const gaps = []; for (let i = from + 1; i < at.length; i++) gaps.push(at[i] - at[i - 1]);
    gaps.sort((a, b) => a - b);
    const fps = (n * 1000) / (now - at[from]), slow = gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.99))];
    series.push(fps); peak = Math.max(peak, fps);
    hudFps.textContent = `${fps.toFixed(0)} fps`;
    hudLine.textContent = `${median(gaps).toFixed(1)} ms   1% low ${(1000 / slow).toFixed(0)}   ${layers.toFixed(0)}/${shaders} shaders`;
    const g = hudGraph.getContext('2d'), w = hudGraph.width, h = hudGraph.height, bars = Math.ceil((SETTLE + WINDOW) / 250), step = w / bars;
    g.clearRect(0, 0, w, h); g.fillStyle = getComputedStyle(hud).color;
    series.slice(-bars).forEach((v, i) => { const y = Math.max(2, (v / peak) * h); g.fillRect(i * step, h - y, Math.max(1, step - 2), y); });
  };
}

let token = 0;
const stage = $('stage');
const fit = () => { const f = stage.firstElementChild; if (f) f.style.transform = `scale(${stage.clientWidth / f.width})`; };
new ResizeObserver(fit).observe(stage);

async function takeIn(build, design, mine) {
  const frame = document.createElement('iframe');
  frame.title = build;
  frame.tabIndex = -1;
  const size = designs.find((d) => d.id === design);
  frame.width = size.width ?? 1920;
  frame.height = size.height ?? 1080;
  frame.style.width = `${frame.width}px`;
  frame.style.height = `${frame.height}px`;
  frame.src = `${build}/${design}.html`;
  await new Promise((loaded) => { frame.onload = loaded; stage.replaceChildren(frame, hud); fit(); });
  const play = () => frame.contentDocument?.getElementById('play');
  for (const end = Date.now() + 60000; play()?.disabled !== false; await wait(100)) {
    if (mine !== token) return null;
    if (Date.now() > end) throw new Error('The graphic did not load.');
  }
  const win = frame.contentWindow, seen = watch(win);
  play().click();
  return { win, seen };
}
const running = (on) => { $('run').disabled = $('design').disabled = on; $('stop').disabled = !on; };
$('stop').addEventListener('click', () => { token++; stage.replaceChildren(); running(false); $('status').textContent = 'Stopped.'; });

$('controls').addEventListener('submit', async (event) => {
  event.preventDefault();
  const mine = ++token, design = $('design').value, got = { before: [], after: [] };
  peak = 0;
  const { shaders } = designs.find((d) => d.id === design);
  let hidden = false, n = 0, free = () => {};
  const seen = () => { hidden = true; };
  document.addEventListener('visibilitychange', seen);
  running(true);
  $('results').hidden = true;
  $('facts').textContent = '';
  try {
    stage.replaceChildren();
    $('status').textContent = 'Reading the display rate';
    // The page has to change on every frame, or the browser slows an idle page down.
    const probe = document.createElement('i');
    probe.className = 'probe';
    stage.replaceChildren(probe);
    const display = (await record(window, 1000, (n) => { probe.style.opacity = n % 2 ? 1 : 0.5; })).fps;
    for (let round = 1; round <= ROUNDS; round++) for (const build of round % 2 ? ['before', 'after'] : ['after', 'before']) {
      if (mine !== token) return;
      $('status').textContent = `${build === 'before' ? 'Before' : 'After'}, take ${++n} of ${ROUNDS * 2}`;
      const live = meter(build, shaders), graphic = await takeIn(build, design, mine);
      if (!graphic) return;
      const { win, seen } = graphic;
      free = seen.free;
      await record(win, SETTLE, undefined, live, seen);
      if (mine !== token) return;
      const take = await record(win, WINDOW, undefined, live, seen);
      if (mine !== token) return;
      if (hidden) throw new Error('The page was hidden. Keep it in front and compare again.');
      if (take.layers < shaders * 0.98) throw new Error(`${build === 'before' ? 'Before' : 'After'}, take ${n}: ${take.layers.toFixed(1)} of ${shaders} shaders were drawn, so the result does not count. Close this window, open a new one and compare again.`);
      got[build].push(take);
      stage.replaceChildren();
      free();
      await wait(GAP);
    }
    show(design, got, display);
  } catch (error) {
    $('status').textContent = error.message;
  } finally {
    document.removeEventListener('visibilitychange', seen);
    free();
    if (mine === token) running(false);
  }
});

function show(design, got, display) {
  const row = (name, key, digits, higherIsBetter) => {
    const tr = document.createElement('tr'), th = document.createElement('th');
    th.scope = 'row'; th.textContent = name; tr.append(th);
    for (const build of ['before', 'after']) {
      const v = got[build].map((t) => t[key]), td = document.createElement('td'), range = document.createElement('small');
      range.textContent = `${Math.min(...v).toFixed(digits)} to ${Math.max(...v).toFixed(digits)}`;
      td.append(median(v).toFixed(digits), range); tr.append(td);
    }
    const change = (median(got.after.map((t) => t[key])) / median(got.before.map((t) => t[key])) - 1) * 100, td = document.createElement('td');
    td.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(0)}%`;
    if (Math.abs(change) >= 5) td.className = change > 0 === higherIsBetter ? 'up' : 'down';
    tr.append(td);
    return tr;
  };
  $('results').tBodies[0].replaceChildren(row('Frames per second', 'fps', 0, true), row('Main thread per frame, ms', 'work', 1, false));
  const uncapped = display > 250;
  $('facts').textContent = `${uncapped ? 'Vsync off' : `Display ${display.toFixed(0)} Hz`}. ${gpu()}. Median of ${ROUNDS} takes, with the range below it.`;
  $('results').hidden = false;
  $('status').textContent = '';
  window.benchResult = { design, display, got };
}

const flags = '--no-first-run --disable-gpu-vsync --disable-frame-rate-limit', url = location.href.split(/[?#]/)[0], agent = navigator.userAgent;
const commands = /Mac/.test(agent) ? [`open -na "Google Chrome" --args --user-data-dir=/tmp/ograf-bench ${flags} ${url}`]
  : /Windows/.test(agent) ? [`cmd /c start msedge --user-data-dir=%TEMP%\\ograf-bench ${flags} ${url}`]
  : [`google-chrome --user-data-dir=/tmp/ograf-bench ${flags} ${url}`];
$('commands').replaceChildren(...commands.map((command) => {
  const line = document.createElement('div'), code = document.createElement('code'), copy = document.createElement('button');
  line.className = 'cmd'; code.textContent = command; code.tabIndex = 0; copy.type = 'button'; copy.textContent = 'Copy';
  copy.addEventListener('click', async () => {
    // The clipboard API is missing on plain http pages, such as this page served on a local network.
    if (navigator.clipboard) await navigator.clipboard.writeText(command);
    else { getSelection().selectAllChildren(code); document.execCommand('copy'); }
    copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); });
  line.append(code, copy);
  return line;
}));
