import { chromium } from 'playwright-core';
import fs from 'node:fs';

const OUT = '.shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({
  viewport: { width: 915, height: 412 },
  deviceScaleFactor: 2.5,
  hasTouch: true,
  isMobile: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
const state = () => page.evaluate(() => window.__cinderfall.state());
const rect = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 };
}, sel);
const viewport = () => page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
const inside = (r, v) => !!r && r.x >= -1 && r.y >= -1 && r.right <= v.w + 1 && r.bottom <= v.h + 1;
const overlap = (a, b) => !!a && !!b && a.x < b.right - 0.5 && a.right > b.x + 0.5 && a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;
const campaignStore = () => page.evaluate(() => JSON.parse(localStorage.getItem('cinderfall.campaign.v1') || 'null'));

await page.goto('http://127.0.0.1:5173/?touch=1&debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await sleep(1400);

// ============================================================ menu (touch)
let vp = await viewport();
let s = await state();
check('touch mode detected', s.isTouch === true && await page.evaluate(() => document.body.classList.contains('is-touch')));
check('compact mobile plan (medium preset, lower DPR)', s.preset === 'medium' && s.dpr <= 1.2, `preset=${s.preset} dpr=${s.dpr} step=${s.adaptiveStep}`);
check('desktop key hints hidden on touch', !(await page.isVisible('#menu-quickhints')) && !(await page.isVisible('#play-key-hint')));
const playR = await rect('#btn-play');
const arenaR = await rect('#btn-arena');
const recR = await rect('.record-card');
const footFs = await rect('#btn-fullscreen');
check('mobile menu CTA + fullscreen chip fit in landscape viewport', inside(playR, vp) && inside(arenaR, vp) && inside(recR, vp) && inside(footFs, vp), JSON.stringify({ playR, recR, footFs }));
const vpMeta = await page.getAttribute('meta[name="viewport"]', 'content');
check('viewport meta allows accessibility zoom outside gameplay', !/user-scalable\s*=\s*no/i.test(vpMeta || '') && !/maximum-scale\s*=\s*1(\.0)?\b/i.test(vpMeta || ''), vpMeta);
check('menu pinch/double-tap gesture stays native', await page.evaluate(() => {
  const el = document.getElementById('screen-menu');
  const t1 = new Touch({ identifier: 1, target: el, clientX: 100, clientY: 100 });
  const t2 = new Touch({ identifier: 2, target: el, clientX: 200, clientY: 100 });
  const ev = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t1, t2] });
  el.dispatchEvent(ev);
  const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
  el.dispatchEvent(dbl);
  return !ev.defaultPrevented && !dbl.defaultPrevented;
}));
await page.screenshot({ path: `${OUT}/mobile-01-menu.jpg`, type: 'jpeg', quality: 82 });

// controls manual via tap
await page.tap('#btn-controls');
await sleep(250);
const cpR = await rect('#controls-panel');
const cpText = await page.textContent('#controls-panel');
check('touch controls manual opens with 3 weapons + aim/fire/fullscreen tips', (await page.isVisible('#controls-panel')) && inside(cpR, vp) && /Sniper/i.test(cpText) && /MIRA/.test(cpText) && /Fullscreen/i.test(cpText), JSON.stringify({ x: cpR.x, y: cpR.y, w: cpR.w, h: cpR.h }));
await page.screenshot({ path: `${OUT}/mobile-02-controls.jpg`, type: 'jpeg', quality: 82 });
await page.tap('#btn-controls-close');
await sleep(200);

// ============================================================ start campaign on touch
await page.tap('#btn-play');
await sleep(1200);
s = await state();
vp = await viewport();
check('tap on GIOCA starts procedural campaign level 1', s.mode === 'playing' && s.gameMode === 'level' && s.level === 1 && s.theme === 'ember', JSON.stringify({ mode: s.mode, gameMode: s.gameMode, level: s.level, theme: s.theme }));
check('touch controls + HUD visible', await page.isVisible('#touch-controls') && await page.isVisible('#hud'));
check('canvas fills viewport', await page.evaluate(() => { const c = document.getElementById('game-canvas'); const r = c.getBoundingClientRect(); return Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1; }));
const level1Yaw = s.player.yaw;
const level1Start = s.start;
const cp0 = await campaignStore();
check('autosave checkpoint written on mobile start', !!cp0 && cp0.currentLevel === 1 && cp0.levelSeed === s.campaign.levelSeed && cp0.levelSeed > 0);

// HUD layout + dedicated fullscreen button
const sel = {
  wave: '.hud-wave', score: '.hud-score', actions: '.hud-actions', fs: '#btn-hud-fullscreen', audio: '#btn-hud-audio', pause: '#btn-hud-pause',
  health: '#hud-health', weapon: '#hud-weapon', objective: '#hud-objective',
  stick: '#stick-zone', fire: '#btn-touch-fire', dash: '#btn-touch-dash', aim: '#btn-touch-aim', sw: '#btn-touch-switch', look: '#look-zone',
};
const R = {};
for (const [k, v] of Object.entries(sel)) R[k] = await rect(v);
check('fullscreen toggle visible during touch gameplay, inside top-right HUD', R.fs.visible && inside(R.fs, vp) && (await page.getAttribute('#btn-hud-fullscreen', 'aria-label')).length > 3, JSON.stringify(R.fs));
check('all mobile HUD / touch controls inside viewport', Object.values(R).every((r) => inside(r, vp)), JSON.stringify({ fire: R.fire, health: R.health, weapon: R.weapon, sw: R.sw, aim: R.aim }));
check('top HUD blocks do not overlap', !overlap(R.wave, R.score) && !overlap(R.score, R.actions) && !overlap(R.fs, R.audio) && !overlap(R.audio, R.pause));
check('HUD clusters do not overlap (fullscreen/weapon, health/stick, actions/weapon)', !overlap(R.actions, R.weapon) && !overlap(R.health, R.stick) && !overlap(R.weapon, R.sw));
check('touch buttons do not overlap each other or the stick', !overlap(R.stick, R.dash) && !overlap(R.fire, R.sw) && !overlap(R.fire, R.dash) && !overlap(R.fire, R.aim) && !overlap(R.aim, R.sw) && !overlap(R.aim, R.dash) && !overlap(R.objective, R.stick) && !overlap(R.objective, R.fire) && !overlap(R.objective, R.dash));
await page.screenshot({ path: `${OUT}/mobile-03-play.jpg`, type: 'jpeg', quality: 82 });

// ============================================================ fullscreen controller (HUD button)
const readFs = () => page.evaluate(() => {
  const g = window.__cinderfall.game;
  const btn = document.getElementById('btn-hud-fullscreen');
  return {
    active: g.isFullscreenActive(), pseudo: g.fullscreenPseudo, native: !!document.fullscreenElement,
    body: document.body.className, pressed: btn.getAttribute('aria-pressed'), label: btn.getAttribute('aria-label'),
    inner: [innerWidth, innerHeight],
  };
});
const fs0 = await readFs();
await page.tap('#btn-hud-fullscreen');
await sleep(700);
const fs1 = await readFs();
check('HUD fullscreen button toggles immersive mode', fs1.active !== fs0.active && fs1.pressed === String(fs1.active), JSON.stringify({ before: fs0.active, after: fs1.active, native: fs1.native, pseudo: fs1.pseudo }));
check('fullscreen state reflected in body classes and aria label', fs1.active
  ? ((fs1.native && /is-fullscreen/.test(fs1.body)) || (fs1.pseudo && /is-pseudo-fullscreen/.test(fs1.body))) && /Esci/i.test(fs1.label)
  : !/is-(pseudo-)?fullscreen/.test(fs1.body) && /Attiva/i.test(fs1.label), `${fs1.body} | ${fs1.label}`);
await page.screenshot({ path: `${OUT}/mobile-04-fullscreen.jpg`, type: 'jpeg', quality: 82 });
const fsBtnAfter = await rect('#btn-hud-fullscreen');
check('fullscreen button stays reachable after resize/enter', inside(fsBtnAfter, await viewport()) && fsBtnAfter.visible, JSON.stringify(fsBtnAfter));
await page.tap('#btn-hud-fullscreen');
await sleep(700);
const fs2 = await readFs();
check('HUD fullscreen button toggles back cleanly with matching aria state', fs2.active === fs0.active && fs2.pressed === String(fs2.active) && fs2.active
  ? ((fs2.native && /is-fullscreen/.test(fs2.body)) || (fs2.pseudo && /is-pseudo-fullscreen/.test(fs2.body))) && /Esci/i.test(fs2.label)
  : !fs2.native && !/is-(pseudo-)?fullscreen/.test(fs2.body) && /Attiva/i.test(fs2.label), JSON.stringify({ before: fs0.active, afterFirst: fs1.active, afterSecond: fs2.active, body: fs2.body, label: fs2.label }));

// pseudo-fullscreen fallback when the Fullscreen API rejects
await page.evaluate(() => {
  if (window.__cinderfall.game.isFullscreenActive()) window.__cinderfall.game.toggleFullscreen();
  window.__origReqFS = Element.prototype.requestFullscreen;
  Element.prototype.requestFullscreen = () => Promise.reject(new Error('fullscreen blocked'));
});
await sleep(450);
await page.tap('#btn-hud-fullscreen');
await sleep(550);
const fsPseudo = await readFs();
check('graceful pseudo-fullscreen fallback engages when API is blocked', fsPseudo.active === true && fsPseudo.pseudo === true && /is-pseudo-fullscreen/.test(fsPseudo.body) && fsPseudo.pressed === 'true' && /Esci/i.test(fsPseudo.label), JSON.stringify(fsPseudo));
await page.tap('#btn-hud-fullscreen');
await sleep(450);
const fsPseudoOut = await readFs();
check('pseudo-fullscreen can be exited cleanly', fsPseudoOut.active === false && !/is-pseudo-fullscreen/.test(fsPseudoOut.body) && fsPseudoOut.pressed === 'false');
await page.evaluate(() => { Element.prototype.requestFullscreen = window.__origReqFS; });
await sleep(250);
vp = await viewport();
// Recompute rects after fullscreen round-trips
for (const [k, v] of Object.entries(sel)) R[k] = await rect(v);

// ============================================================ CDP touch helpers
const cdp = await ctx.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })),
});

// Freeze scheduled campaign spawns so touch tests are deterministic.
await page.evaluate(({ x, z, yaw }) => {
  const g = window.__cinderfall.game;
  g.enemies.clear(); g.levelGroupIndex = 0; g.levelGroupTimer = -1e9;
  g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100;
}, { x: level1Start.x, z: level1Start.z, yaw: level1Yaw });
await sleep(120);

// 1) Virtual joystick movement
const scx = R.stick.x + R.stick.w / 2;
const scy = R.stick.y + R.stick.h / 2;
const p0 = (await state()).player;
await touch('touchStart', [{ x: scx, y: scy, id: 1 }]);
await touch('touchMove', [{ x: scx, y: scy - 46, id: 1 }]);
await sleep(620);
const stickActive = await page.evaluate(() => document.getElementById('stick-zone').classList.contains('is-active'));
await touch('touchEnd', []);
await sleep(150);
const p1 = (await state()).player;
const joyDist = Math.hypot(p1.x - p0.x, p1.z - p0.z);
check('virtual joystick moves the player forward smoothly', joyDist > 2.0 && stickActive, `dist=${joyDist.toFixed(2)} active=${stickActive}`);
check('joystick releases to neutral on touch end', await page.evaluate(() => { const g = window.__cinderfall.game; const m = g.input.getMove(); return Math.abs(m.x) < 0.01 && Math.abs(m.z) < 0.01; }));

// 2) Drag-look on the look zone
const lookX = R.look.x + R.look.w * 0.45;
const lookY = R.look.y + R.look.h * 0.38;
const y0 = (await state()).player.yaw;
await touch('touchStart', [{ x: lookX, y: lookY, id: 2 }]);
for (let i = 1; i <= 5; i++) {
  await touch('touchMove', [{ x: lookX + i * 14, y: lookY + i * 2, id: 2 }]);
  await sleep(28);
}
await touch('touchEnd', []);
await sleep(150);
const lookS = (await state()).player;
check('drag on the look zone turns the camera', Math.abs(lookS.yaw - y0) > 0.1, `yaw ${y0.toFixed(2)} -> ${lookS.yaw.toFixed(2)}`);

// 3) Hold FUOCO fires continuously and kills a target (touch aim assist)
await page.evaluate(({ x, z, yaw }) => {
  const g = window.__cinderfall.game;
  g.enemies.clear();
  g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100;
}, { x: level1Start.x, z: level1Start.z, yaw: level1Yaw });
await sleep(80);
await page.evaluate(({ x, z, yaw }) => {
  window.__cinderfall.spawn('stalker', x - Math.sin(yaw) * 4.2, z - Math.cos(yaw) * 4.2);
}, { x: level1Start.x, z: level1Start.z, yaw: level1Yaw });
await sleep(1060);
const fxc = R.fire.x + R.fire.w / 2;
const fyc = R.fire.y + R.fire.h / 2;
const ammo0 = (await state()).weapon.ammo;
await page.evaluate(({ yaw }) => { const g = window.__cinderfall.game; g.player.yaw = yaw; g.player.pitch = -0.04; g.player.health = 100; }, { yaw: level1Yaw });
await touch('touchStart', [{ x: fxc, y: fyc, id: 3 }]);
await sleep(650);
const firingState = await page.evaluate(() => {
  const g = window.__cinderfall.game;
  return { firing: g.input.firing, pressed: document.getElementById('btn-touch-fire').classList.contains('is-pressed') };
});
await touch('touchEnd', []);
await sleep(180);
s = await state();
check('holding FUOCO fires, shows pressed state and blocks release firing', firingState.firing === true && firingState.pressed === true && (await page.evaluate(() => window.__cinderfall.game.input.firing)) === false, JSON.stringify(firingState));
check('assault rounds hit and kill the target on touch', s.kills >= 1 && s.weapon.ammo < ammo0 && s.score > 0, `ammo ${ammo0}->${s.weapon.ammo} kills=${s.kills} score=${s.score}`);
check('touch zoom/scroll guards active during play', await page.evaluate(() => {
  const html = document.documentElement;
  const canvas = document.getElementById('game-canvas');
  const look = document.getElementById('look-zone');
  const t1 = new Touch({ identifier: 1, target: look, clientX: 420, clientY: 180 });
  const t2 = new Touch({ identifier: 2, target: look, clientX: 500, clientY: 180 });
  const pinch = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t1, t2] });
  look.dispatchEvent(pinch);
  const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
  canvas.dispatchEvent(dbl);
  const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
  window.dispatchEvent(wheel);
  return html.classList.contains('is-playing') && getComputedStyle(html).touchAction === 'none' && getComputedStyle(look).touchAction === 'none' && pinch.defaultPrevented && dbl.defaultPrevented && wheel.defaultPrevented;
}));
await page.screenshot({ path: `${OUT}/mobile-05-combat.jpg`, type: 'jpeg', quality: 82 });

// 4) Switch weapon via touch button: assault -> shotgun -> sniper
await page.tap('#btn-touch-switch');
await sleep(560);
s = await state();
check('ARMA button switches Assault -> Shotgun and updates label', s.weapon.id === 'shotgun' && (await page.textContent('#touch-switch-label')).trim() === 'SNIPER', `weapon=${s.weapon.id} label=${await page.textContent('#touch-switch-label')}`);
await page.tap('#btn-touch-switch');
await sleep(560);
s = await state();
check('ARMA button switches Shotgun -> Sniper and updates label', s.weapon.id === 'sniper' && (await page.textContent('#touch-switch-label')).trim() === 'ASSAULT', `weapon=${s.weapon.id} label=${await page.textContent('#touch-switch-label')}`);

// 5) Hold MIRA + tap FUOCO simultaneously with two fingers (sniper scope + shot)
const axc = R.aim.x + R.aim.w / 2;
const ayc = R.aim.y + R.aim.h / 2;
const sniperAmmo0 = (await state()).weapon.ammo;
await touch('touchStart', [{ x: axc, y: ayc, id: 10 }]);
await sleep(480);
s = await state();
check('holding MIRA scopes the sniper rifle on touch (26° FOV + overlay)', s.weapon.id === 'sniper' && s.scoped === true && s.fov < 30 && (await page.evaluate(() => document.body.classList.contains('is-scoped'))), `fov=${s.fov.toFixed(1)} scoped=${s.scoped}`);
await page.screenshot({ path: `${OUT}/mobile-06-scope.jpg`, type: 'jpeg', quality: 82 });
await touch('touchStart', [{ x: axc, y: ayc, id: 10 }, { x: fxc, y: fyc, id: 11 }]);
await sleep(380);
const scopeFire = await page.evaluate(() => { const g = window.__cinderfall.game; const st = g.getDebugState(); return { firing: g.input.firing, aiming: g.input.isAiming(), scoped: st.scoped, ammo: st.weapon.ammo }; });
await touch('touchEnd', []);
await sleep(320);
const scopeAfter = await page.evaluate(() => { const g = window.__cinderfall.game; const st = g.getDebugState(); return { firing: g.input.firing, aiming: g.input.isAiming(), scoped: st.scoped, body: document.body.classList.contains('is-scoped') }; });
check('MIRA + FUOCO multi-touch fires while scoped and releases cleanly', scopeFire.firing === true && scopeFire.aiming === true && scopeFire.scoped === true && scopeFire.ammo < sniperAmmo0 && scopeAfter.firing === false && scopeAfter.aiming === false && !scopeAfter.scoped && !scopeAfter.body, JSON.stringify({ scopeFire, scopeAfter }));

// 6) Three-finger multi-touch: joystick + look drag + hold fire simultaneously
await page.evaluate(({ x, z, yaw }) => {
  const g = window.__cinderfall.game;
  g.enemies.clear(); g.levelGroupIndex = 0; g.levelGroupTimer = -1e9;
  g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100;
  g.weapons.switchTo('assault');
}, { x: level1Start.x, z: level1Start.z, yaw: level1Yaw });
await sleep(560);
s = await state();
const triAmmo0 = s.weapon.ammo;
const triYaw0 = s.player.yaw;
// finger A on stick pushed forward
await touch('touchStart', [{ x: scx, y: scy, id: 21 }]);
await touch('touchMove', [{ x: scx, y: scy - 46, id: 21 }]);
await sleep(70);
// finger B lands on look zone and drags right while A stays held
await touch('touchStart', [{ x: scx, y: scy - 46, id: 21 }, { x: lookX, y: lookY, id: 22 }]);
for (let i = 1; i <= 4; i++) {
  await touch('touchMove', [{ x: scx, y: scy - 46, id: 21 }, { x: lookX + i * 16, y: lookY, id: 22 }]);
  await sleep(28);
}
// finger C holds the fire button while stick + look remain down
await touch('touchStart', [{ x: scx, y: scy - 46, id: 21 }, { x: lookX + 64, y: lookY, id: 22 }, { x: fxc, y: fyc, id: 23 }]);
await sleep(620);
const tri = await page.evaluate(() => {
  const g = window.__cinderfall.game;
  const st = g.getDebugState();
  return { firing: g.input.firing, move: g.input.getMove(), pressed: document.getElementById('btn-touch-fire').classList.contains('is-pressed'), ammo: st.weapon.ammo, yaw: st.player.yaw, x: st.player.x, z: st.player.z };
});
await touch('touchEnd', []);
await sleep(200);
const triAfter = await page.evaluate(() => { const g = window.__cinderfall.game; return { firing: g.input.firing, move: g.input.getMove() }; });
const triMoved = Math.hypot(tri.x - level1Start.x, tri.z - level1Start.z);
check('multi-touch: joystick + drag-look + hold-fire all work at once', tri.firing === true && tri.pressed === true && tri.move.z > 0.5 && tri.ammo < triAmmo0 && Math.abs(tri.yaw - triYaw0) > 0.05 && triMoved > 0.8, JSON.stringify({ firing: tri.firing, move: tri.move, ammo: `${triAmmo0}->${tri.ammo}`, yawDelta: (tri.yaw - triYaw0).toFixed(2), moved: triMoved.toFixed(2) }));
check('releasing all three fingers resets movement and fire', triAfter.firing === false && Math.abs(triAfter.move.x) < 0.01 && Math.abs(triAfter.move.z) < 0.01, JSON.stringify(triAfter));

// 7) Dash button
await page.evaluate(({ x, z, yaw }) => { const g = window.__cinderfall.game; g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100; }, { x: level1Start.x, z: level1Start.z, yaw: level1Yaw });
await sleep(80);
const dp0 = (await state()).player;
const dxc = R.dash.x + R.dash.w / 2;
const dyc = R.dash.y + R.dash.h / 2;
await touch('touchStart', [{ x: dxc, y: dyc, id: 31 }]);
await sleep(60);
await touch('touchEnd', []);
await sleep(220);
const dsState = await state();
const dashMoved = Math.hypot(dsState.player.x - dp0.x, dsState.player.z - dp0.z);
check('SCATTO touch button triggers a dash', dsState.dash < 0.95 && dashMoved > 0.8, `moved=${dashMoved.toFixed(2)} dash=${dsState.dash.toFixed(2)}`);

// 8) Pause via HUD + accessibility zoom outside play + resume restores guards
await page.tap('#btn-hud-pause');
await sleep(380);
s = await state();
check('HUD pause button pauses on mobile', s.mode === 'paused' && await page.isVisible('#screen-pause'), `mode=${s.mode}`);
check('pause releases playing flags', await page.evaluate(() => !document.documentElement.classList.contains('is-playing')));
const pauseGestures = await page.evaluate(() => {
  const panel = document.querySelector('#screen-pause .panel');
  const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
  panel.dispatchEvent(dbl);
  const t1 = new Touch({ identifier: 1, target: panel, clientX: 420, clientY: 180 });
  const t2 = new Touch({ identifier: 2, target: panel, clientX: 500, clientY: 180 });
  const pinch = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t1, t2] });
  panel.dispatchEvent(pinch);
  return { dbl: dbl.defaultPrevented, pinch: pinch.defaultPrevented };
});
check('zoom gestures over pause overlay are not blocked', pauseGestures.dbl === false && pauseGestures.pinch === false, JSON.stringify(pauseGestures));
const resumeR = await rect('#btn-resume');
const pauseFsR = await rect('#btn-fullscreen-pause');
check('pause panel fits mobile landscape and offers fullscreen chip', inside(resumeR, vp) && inside(pauseFsR, vp) && (await page.isVisible('#btn-fullscreen-pause')), JSON.stringify({ resumeR, pauseFsR }));
await page.screenshot({ path: `${OUT}/mobile-07-pause.jpg`, type: 'jpeg', quality: 82 });
await page.tap('#btn-resume');
await sleep(500);
s = await state();
const resumedGuards = await page.evaluate(() => document.documentElement.classList.contains('is-playing') && getComputedStyle(document.documentElement).touchAction === 'none');
check('resume restores play mode and zoom guards', s.mode === 'playing' && resumedGuards, `mode=${s.mode} guards=${resumedGuards}`);

// ============================================================ mobile campaign clear -> level complete -> next level
await page.evaluate(() => { const g = window.__cinderfall.game; g.enemies.clear(); g.levelGroupIndex = 0; g.levelGroupTimer = 0; g.player.health = 100; });
for (let i = 0; i < 45; i++) {
  s = await state();
  if (s.exitActive || s.mode !== 'playing') break;
  await page.evaluate(() => { window.__cinderfall.killAll(); window.__cinderfall.game.player.health = 100; });
  await sleep(900);
}
s = await state();
check('mobile campaign: clearing all groups activates exit portal', s.exitActive === true, `exitActive=${s.exitActive} groups=${s.levelGroupIndex}/${s.levelGroups}`);
check('touch objective chip switches to portal with distance', /PORTALE/.test(await page.textContent('#hud-objective-text')) && /\d+\s?m/.test(await page.textContent('#hud-objective-dist')), `${await page.textContent('#hud-objective-text')} ${await page.textContent('#hud-objective-dist')}`);
await page.screenshot({ path: `${OUT}/mobile-08-exit.jpg`, type: 'jpeg', quality: 82 });
const scoreBefore = s.score;
await page.evaluate(() => { const st = window.__cinderfall.state(); window.__cinderfall.teleport(st.exit.x, st.exit.z); });
await sleep(650);
s = await state();
const lcNextR = await rect('#btn-next-level');
const lcMenuR = await rect('#btn-menu-levelcomplete');
check('mobile level complete screen appears after portal', s.mode === 'levelcomplete' && (await page.isVisible('#screen-levelcomplete')) && /LIVELLO 01 COMPLETATO/.test(await page.textContent('#lc-title')), `mode=${s.mode}`);
check('level complete screen + buttons fit mobile landscape', inside(lcNextR, vp) && inside(lcMenuR, vp), JSON.stringify(lcNextR));
const cp1 = await campaignStore();
check('mobile campaign autosaves level 2 checkpoint + score', cp1.currentLevel === 2 && cp1.unlockedLevel === 2 && cp1.levelSeed > 0 && cp1.totalScore === scoreBefore + 300, JSON.stringify({ level: cp1.currentLevel, total: cp1.totalScore, expected: scoreBefore + 300 }));
await page.screenshot({ path: `${OUT}/mobile-09-levelcomplete.jpg`, type: 'jpeg', quality: 82 });
await page.tap('#btn-next-level');
await sleep(1100);
s = await state();
check('tap LIVELLO SUCCESSIVO loads level 2 frost theme on mobile', s.mode === 'playing' && s.level === 2 && s.theme === 'frost' && await page.isVisible('#touch-controls') && s.score === cp1.totalScore, JSON.stringify({ mode: s.mode, level: s.level, theme: s.theme, score: s.score }));
await page.screenshot({ path: `${OUT}/mobile-10-level2.jpg`, type: 'jpeg', quality: 82 });

// ============================================================ portrait rotate guard + restore
await page.setViewportSize({ width: 412, height: 915 });
await sleep(480);
const rot = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('rotate-overlay')); return { display: cs.display, mode: window.__cinderfall.state().mode, playing: document.documentElement.classList.contains('is-playing') }; });
check('portrait shows rotate guard and pauses the run', rot.display === 'flex' && rot.mode === 'paused' && !rot.playing, JSON.stringify(rot));
await page.screenshot({ path: `${OUT}/mobile-11-portrait.jpg`, type: 'jpeg', quality: 82 });
await page.setViewportSize({ width: 915, height: 412 });
await sleep(480);
const rot2 = await page.evaluate(() => ({ display: getComputedStyle(document.getElementById('rotate-overlay')).display, mode: window.__cinderfall.state().mode }));
check('landscape hides rotate guard', rot2.display === 'none', JSON.stringify(rot2));
const resume2 = await rect('#btn-resume');
await page.tap('#btn-resume');
await sleep(480);
s = await state();
check('resume after rotation returns to level 2', s.mode === 'playing' && s.level === 2, `mode=${s.mode} level=${s.level}`);

// ============================================================ mobile campaign game over + retry
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; });
await sleep(200);
await page.evaluate(() => window.__cinderfall.damage(400));
await sleep(1900);
s = await state();
check('mobile campaign game over screen shows', s.mode === 'gameover' && await page.isVisible('#screen-gameover'), `mode=${s.mode}`);
check('mobile game over shows level stage + checkpoint retry label', (await page.textContent('#go-stage-label')).trim() === 'LIVELLO' && (await page.textContent('#go-stage-val')).trim() === '02' && /RICOMINCIA LIVELLO/.test(await page.textContent('#btn-retry-label')), `${await page.textContent('#go-stage-label')} ${await page.textContent('#go-stage-val')} | ${await page.textContent('#btn-retry-label')}`);
const retryR = await rect('#btn-retry');
const goMenuR = await rect('#btn-menu-gameover');
check('mobile game over screen fits landscape viewport', inside(retryR, vp) && inside(goMenuR, vp), JSON.stringify(retryR));
await page.screenshot({ path: `${OUT}/mobile-12-gameover.jpg`, type: 'jpeg', quality: 82 });
await page.tap('#btn-retry');
await sleep(1000);
s = await state();
check('mobile retry restarts level 2 from checkpoint with full health', s.mode === 'playing' && s.level === 2 && s.theme === 'frost' && s.health === 100 && s.score === cp1.totalScore && s.campaign.levelSeed === cp1.levelSeed, JSON.stringify({ mode: s.mode, level: s.level, hp: s.health, score: s.score }));

// ============================================================ mobile frame rate sample
const fps = await page.evaluate(() => new Promise((resolve) => {
  const g = window.__cinderfall.game;
  const arr = []; let last = performance.now();
  const tick = (now) => {
    arr.push(now - last); last = now;
    if (g.player.health < 45) g.player.health = 100;
    if (arr.length >= 70) resolve(1000 / (arr.reduce((a, b) => a + b, 0) / arr.length));
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}));
check('mobile-emulated rendering keeps interactive frame rate', fps > 40, `fps=${fps.toFixed(1)}`);
check('no console errors on mobile', errors.length === 0, errors.slice(0, 3).join(' | '));
await ctx.close();

// ============================================================ compact 667x375 layout audit
{
  const ctx2 = await browser.newContext({ viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const p2 = await ctx2.newPage();
  const err2 = [];
  p2.on('console', (m) => { if (m.type() === 'error') err2.push(m.text()); });
  p2.on('pageerror', (e) => err2.push('PAGEERROR ' + e.message));
  await p2.goto('http://127.0.0.1:5173/?touch=1&debug=1', { waitUntil: 'load' });
  await p2.waitForFunction(() => !!window.__cinderfall);
  await sleep(1400);
  const menuBtn = await p2.evaluate(() => { const r = document.getElementById('btn-play').getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom }; });
  check('667x375: menu CTA visible', menuBtn.x >= 0 && menuBtn.y >= 0 && menuBtn.right <= 668 && menuBtn.bottom <= 376, JSON.stringify(menuBtn));
  await p2.screenshot({ path: `${OUT}/mobile-13-menu-small.jpg`, type: 'jpeg', quality: 82 });
  await p2.tap('#btn-play');
  await sleep(1300);
  const small = await p2.evaluate(() => {
    const s = window.__cinderfall.state();
    const ids = ['btn-hud-fullscreen', 'btn-hud-pause', 'btn-hud-audio', 'btn-touch-aim', 'btn-touch-fire', 'btn-touch-dash', 'btn-touch-switch', 'stick-zone', 'hud-weapon', 'hud-objective', 'hud-health', '.hud-wave', '.hud-score', '.hud-actions'];
    const rs = {};
    for (const sel of ids) {
      const el = sel.startsWith('.') ? document.querySelector(sel) : document.getElementById(sel);
      const r = el.getBoundingClientRect();
      rs[sel] = { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    }
    return { vw: innerWidth, vh: innerHeight, rs, mode: s.mode, gameMode: s.gameMode };
  });
  const ov = (a, b) => a.x < b.right - 0.5 && a.right > b.x + 0.5 && a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;
  const allIn = Object.values(small.rs).every((r) => r.x >= -1 && r.y >= -1 && r.right <= small.vw + 1 && r.bottom <= small.vh + 1);
  check('667x375: all HUD + touch controls inside viewport', small.mode === 'playing' && small.gameMode === 'level' && allIn, JSON.stringify({ vw: small.vw, vh: small.vh, fs: small.rs['btn-hud-fullscreen'], fire: small.rs['btn-touch-fire'] }));
  check('667x375: no critical overlaps between HUD and touch buttons', !ov(small.rs['.hud-actions'], small.rs['hud-weapon']) && !ov(small.rs['hud-health'], small.rs['stick-zone']) && !ov(small.rs['btn-touch-fire'], small.rs['btn-touch-switch']) && !ov(small.rs['btn-touch-fire'], small.rs['btn-touch-aim']) && !ov(small.rs['stick-zone'], small.rs['btn-touch-dash']) && !ov(small.rs['hud-objective'], small.rs['btn-touch-fire']) && !ov(small.rs['hud-objective'], small.rs['stick-zone']));
  await p2.screenshot({ path: `${OUT}/mobile-14-play-small.jpg`, type: 'jpeg', quality: 82 });
  check('667x375: no console errors', err2.length === 0, err2.slice(0, 3).join(' | '));
  await ctx2.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.name).join('; '));
await browser.close();
process.exit(failed.length ? 1 : 0);
