// Screenshot + play-test tool for Ashen Banner.
// Usage: node shoot.mjs <baseUrl> <outDir>
// Takes the staged shots in shots.json at 1280x720 via CDP (waiting for
// window.__shotReady), then play-tests the real game with real mouse and
// keyboard input: starts battle I, moves a unit, ends turns through a
// full round of enemy AI, casts Ember Nova in the staged skill scene,
// and clicks through the victory screen. Fails on any console error.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [base, outDir] = process.argv.slice(2);
const CHROME = process.env.CHROME
  || process.env.HOME + '/workspace/tools/pptr/chrome-headless-shell/linux-158.0.8127.88/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 9341;

const chrome = spawn(CHROME, [
  '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      let res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
      if (!res.ok) res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`);
      const j = await res.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chrome devtools not up');
}

let msgId = 0;
const pending = new Map();
let ws;
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 600));
  }
  return r.result.value;
}

async function shot(url, file) {
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    try {
      if (await evalJs('window.__shotReady === true')) break;
    } catch { /* navigating */ }
  }
  await sleep(400);
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log('shot', file);
}

async function click(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(80);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(120);
}

async function key(code, keyName) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName });
  await sleep(60);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName });
  await sleep(120);
}

const snap = () => evalJs('window.__tactics.snapshot()');

async function waitFor(label, predicate, timeoutMs = 45000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeoutMs) {
    last = await snap();
    if (predicate(last)) return last;
    await sleep(250);
  }
  throw new Error(`timeout waiting for ${label}; last=${JSON.stringify(last)}`);
}

try {
  ws = new WebSocket(await wsUrl());
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.reject(new Error(JSON.stringify(m.error)));
      else p.resolve(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('console.error: ' + JSON.stringify(m.params.args).slice(0, 400));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      errors.push('log: ' + m.params.entry.text);
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  mkdirSync(outDir, { recursive: true });
  const shots = JSON.parse(readFileSync(new URL('./shots.json', import.meta.url), 'utf8'));
  for (const s of shots) await shot(`${base}/index.html${s.query}`, `${outDir}/${s.name}`);

  // ---- Play-test 1: real game, full round through enemy AI.
  await send('Page.navigate', { url: `${base}/index.html?seed=7&fast=1` });
  await sleep(900);
  let s = await snap();
  console.log('campaign', JSON.stringify(s));
  await click(224, 559); // "Begin battle" on card I
  s = await waitFor('battle start, player phase', (v) => v.screen === 'battle' && v.phase === 'player');
  console.log('battle start', JSON.stringify(s));
  if (!(s.moveTiles > 5)) throw new Error('expected a real movement range');
  // Click the furthest-east reachable tile to move the active unit.
  const dest = await evalJs(`(() => {
    const app = window.__tactics.app;
    let best = null;
    for (const n of app.moveRange.values()) if (!best || n.x > best.x) best = n;
    return [16 + best.x * 62 + 31, 72 + best.y * 62 + 31, best.x, best.y];
  })()`);
  const before = s.active;
  await click(dest[0], dest[1]);
  s = await waitFor('after move', (v) => v.phase === 'player' || v.phase === 'ai' || v.over);
  console.log('moved', before.name, '->', dest[2], dest[3], JSON.stringify(s.active));
  // End turns until round 2 begins: every enemy activation runs for real.
  let guard = 0;
  while (guard++ < 40) {
    s = await snap();
    if (s.over) break;
    if (s.round >= 2 && s.phase === 'player') break;
    if (s.phase === 'player') await key('KeyE', 'e');
    await sleep(350);
  }
  s = await snap();
  console.log('after full round', JSON.stringify(s));
  if (!s.over && s.round < 2) throw new Error('did not complete a full round');
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  writeFileSync('/tmp/ashen-live.jpg', Buffer.from(data, 'base64'));

  // ---- Play-test 2: forecast + strike in the staged cover scene.
  await send('Page.navigate', { url: `${base}/index.html?shot=cover&seed=1&fast=1` });
  await sleep(900);
  s = await snap();
  console.log('cover scene', JSON.stringify(s));
  if (!s.forecast) throw new Error('cover scene should show a forecast');
  const raiderHp = await evalJs('window.__tactics.app.battle.units.find(u => u.x === 8 && u.y === 4).hp');
  await click(16 + 8 * 62 + 31, 72 + 4 * 62 + 31); // strike the pending target
  await sleep(1500);
  const raiderAfter = await evalJs('window.__tactics.app.battle.units.find(u => u.x === 8 && u.y === 4).hp');
  s = await snap();
  console.log('after strike raider hp', raiderHp, '->', raiderAfter, JSON.stringify(s.log));
  if (!s.log.some((l) => /Wren (hits|missed)/.test(l))) throw new Error('strike did not resolve');

  // ---- Play-test 3: Ember Nova in the staged skill scene.
  await send('Page.navigate', { url: `${base}/index.html?shot=skill&seed=1&fast=1` });
  await sleep(900);
  s = await snap();
  console.log('skill scene', JSON.stringify(s));
  await click(16 + 11 * 62 + 31, 72 + 4 * 62 + 31); // aim nova at the Prior
  await sleep(1800);
  s = await snap();
  console.log('after nova', JSON.stringify(s));
  if (!s.log.some((l) => /Ember Nova|burns|dodges/.test(l))) throw new Error('nova did not resolve');

  // ---- Play-test 4: victory screen -> next battle.
  await send('Page.navigate', { url: `${base}/index.html?shot=victory&seed=1&fast=1` });
  await sleep(900);
  s = await snap();
  if (s.overlay !== 'result' || s.over !== 'victory') throw new Error('victory scene wrong: ' + JSON.stringify(s));
  await click(460, 545); // Next battle button
  s = await waitFor('next battle', (v) => v.map === 'terraces' && v.phase === 'player');
  console.log('next battle', JSON.stringify(s));

  if (errors.length) throw new Error('console errors:\n' + errors.join('\n'));
  console.log('PLAYTEST OK — no console errors');
} finally {
  try { ws && ws.close(); } catch { /* already closed */ }
  chrome.kill('SIGTERM');
}
