import { chromium } from 'playwright-core';
import fs from 'node:fs';

const OUT = '.shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' â€” ' + extra : ''}`);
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
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
}, sel);
const viewport = () => page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
const inside = (r, v) => r && r.x >= -1 && r.y >= -1 && r.right <= v.w + 1 && r.bottom <= v.h + 1;

await page.goto('http://127.0.0.1:5173/?touch=1&debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await sleep(1400);
let vp = await viewport();
let s = await state();
check('touch mode detected', s.isTouch === true && await page.evaluate(() => document.body.classList.contains('is-touch')));
check('compact mobile plan (medium preset, lower DPR)', s.preset === 'medium' && s.dpr <= 1.2, `preset=${s.preset} dpr=${s.dpr} step=${s.adaptiveStep}`);
check('desktop key hints replaced on touch', !(await page.isVisible('#menu-quickhints')) && !(await page.isVisible('#play-key-hint')));
const playR = await rect('#btn-play');
const recR = await rect('.record-card');
const footR = await rect('.menu-footer');
check('mobile menu CTA fits in landscape viewport', inside(playR, vp) && inside(recR, vp) && inside(footR, vp), JSON.stringify({ vp, playR, recR }));
await page.screenshot({ path: `${OUT}/mobile-01-menu.png`, type: 'png' });

// Controls panel via tap
await page.tap('#btn-controls');
await sleep(250);
const cpR = await rect('#controls-panel');
check('touch controls manual opens and fits', await page.isVisible('#controls-panel') && cpR.x >= 0 && cpR.right <= vp.w + 1 && cpR.y >= 0 && cpR.bottom <= vp.h + 1, JSON.stringify(cpR));
await page.screenshot({ path: `${OUT}/mobile-02-controls.png`, type: 'png' });
await page.tap('#btn-controls-close');
await sleep(200);

// Play via tap
await page.tap('#btn-play');
await sleep(700);
s = await state();
check('tap on GIOCA starts a run', s.mode === 'playing' && s.wave === 1, `mode=${s.mode}`);
check('touch controls visible, HUD visible', await page.isVisible('#touch-controls') && await page.isVisible('#hud'));
check('canvas fills viewport', await page.evaluate(() => { const c = document.getElementById('game-canvas'); const r = c.getBoundingClientRect(); return Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1; }));
// HUD element bounds
const hudBs = {};
for (const sel of ['.hud-wave', '.hud-score', '.hud-actions', '#hud-health', '#hud-weapon', '#btn-touch-fire', '#btn-touch-dash', '#btn-touch-switch', '#stick-zone']) {
  hudBs[sel] = await rect(sel);
}
const allIn = Object.values(hudBs).every((r) => inside(r, vp));
check('all mobile HUD / touch controls inside viewport', allIn, JSON.stringify({ fire: hudBs['#btn-touch-fire'], health: hudBs['#hud-health'], weapon: hudBs['#hud-weapon'], dash: hudBs['#btn-touch-dash'], sw: hudBs['#btn-touch-switch'] }));
// overlap check between main clusters
const overlap = (a, b) => a && b && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
check('top HUD blocks do not overlap', !overlap(hudBs['.hud-wave'], hudBs['.hud-score']) && !overlap(hudBs['.hud-score'], hudBs['.hud-actions']));
check('mobile HUD clusters do not overlap (health/stick, actions/weapon, stick/dash, weapon/switch)', !overlap(hudBs['#hud-health'], hudBs['#stick-zone']) && !overlap(hudBs['.hud-actions'], hudBs['#hud-weapon']) && !overlap(hudBs['#stick-zone'], hudBs['#btn-touch-dash']) && !overlap(hudBs['#hud-weapon'], hudBs['#btn-touch-switch']) && !overlap(hudBs['#btn-touch-fire'], hudBs['#btn-touch-switch']), `health=${JSON.stringify(hudBs['#hud-health'])} weapon=${JSON.stringify(hudBs['#hud-weapon'])} actions=${JSON.stringify(hudBs['.hud-actions'])}`);
await sleep(600);
await page.screenshot({ path: `${OUT}/mobile-03-play.png`, type: 'png' });

// Use CDP touch to exercise joystick, look drag, fire button, dash, switch.
const cdp = await ctx.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })) });

// Clear wave and enemies for deterministic checks
await page.evaluate(() => { const g = window.__cinderfall.game; g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0; g.waveState = 'cleared'; g.clearTimer = 999; g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; g.player.yaw = 0; g.player.pitch = 0; });
await sleep(100);

// 1) Joystick: push up for 600ms
const stick = hudBs['#stick-zone'];
const scx = stick.x + stick.w / 2;
const scy = stick.y + stick.h / 2;
const p0 = (await state()).player;
await touch('touchStart', [{ x: scx, y: scy, id: 1 }]);
await touch('touchMove', [{ x: scx, y: scy - 48, id: 1 }]);
await sleep(650);
await touch('touchEnd', []);
await sleep(120);
const p1 = (await state()).player;
check('virtual joystick moves the player forward', p1.z < p0.z - 2.0, `z ${p0.z.toFixed(2)} -> ${p1.z.toFixed(2)}`);

// 2) Look drag with a second finger while stick might not be active: drag right by 70px
const y0 = (await state()).player.yaw;
await touch('touchStart', [{ x: 560, y: 190, id: 2 }]);
for (let i = 1; i <= 5; i++) {
  await touch('touchMove', [{ x: 560 + i * 14, y: 190, id: 2 }]);
  await sleep(28);
}
await touch('touchEnd', []);
await sleep(150);
const y1 = (await state()).player.yaw;
check('drag on right side turns the camera', Math.abs(y1 - y0) > 0.1, `yaw ${y0.toFixed(2)} -> ${y1.toFixed(2)}`);

// 3) Fire button hold: spawn a target in front, aim yaw=0, hold touch on fire for 800ms
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; g.player.yaw = 0; g.player.pitch = 0; window.__cinderfall.spawn('stalker', 0, -6); });
await sleep(1050);
const fireB = hudBs['#btn-touch-fire'];
const fx = fireB.x + fireB.w / 2;
const fy = fireB.y + fireB.h / 2;
const ammo0 = (await state()).weapon.ammo;
await touch('touchStart', [{ x: fx, y: fy, id: 3 }]);
await sleep(850);
const firingState = await page.evaluate(() => ({ firing: window.__cinderfall.game.input.firing, pressed: document.getElementById('btn-touch-fire').classList.contains('is-pressed') }));
await touch('touchEnd', []);
await sleep(200);
s = await state();
check('holding FUOCO fires and shows pressed state', firingState.firing === true && firingState.pressed === true && (s.weapon.ammo < ammo0 || s.kills > 0), JSON.stringify({ firing: firingState, ammo0, ammo: s.weapon.ammo, kills: s.kills, score: s.score }));
await page.screenshot({ path: `${OUT}/mobile-04-combat.png`, type: 'png' });

// 4) Switch weapon via touch button
await page.tap('#btn-touch-switch');
await sleep(520);
s = await state();
check('ARMA touch button switches to Breacher', s.weapon.id === 'scatter', `weapon=${s.weapon.id} ammo=${s.weapon.ammo}`);

// 5) Dash via touch button
const dp0 = (await state()).player;
const dashB = hudBs['#btn-touch-dash'];
await touch('touchStart', [{ x: dashB.x + dashB.w / 2, y: dashB.y + dashB.h / 2, id: 4 }]);
await sleep(60);
await touch('touchEnd', []);
await sleep(220);
const ds = await state();
const moved = Math.hypot(ds.player.x - dp0.x, ds.player.z - dp0.z);
check('SCATTO touch button triggers a dash', ds.dash < 0.95 && moved > 1.5, `moved=${moved.toFixed(2)} dash=${ds.dash.toFixed(2)}`);

// 6) Multi-touch: stick + fire simultaneously
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; g.player.yaw = 0; g.player.pitch = 0; });
const ammo1 = (await state()).weapon.ammo;
await touch('touchStart', [{ x: scx, y: scy, id: 5 }]);
await touch('touchMove', [{ x: scx, y: scy - 46, id: 5 }]);
await touch('touchStart', [{ x: scx, y: scy - 46, id: 5 }, { x: fireB.x + fireB.w / 2, y: fireB.y + fireB.h / 2, id: 6 }]);
await sleep(650);
const both = await page.evaluate(() => ({ firing: window.__cinderfall.game.input.firing, move: window.__cinderfall.game.input.getMove() }));
await touch('touchEnd', []);
await sleep(180);
s = await state();
check('multi-touch: move + fire at the same time', both.firing && both.move.z > 0.5 && s.weapon.ammo < ammo1 && s.player.z < -0.8, JSON.stringify({ both, ammo1, ammo: s.weapon.ammo, z: s.player.z.toFixed(2) }));

// 7) Pause via HUD button & resume
await page.tap('#btn-hud-pause');
await sleep(350);
s = await state();
check('HUD pause button pauses on mobile', s.mode === 'paused' && await page.isVisible('#screen-pause'), `mode=${s.mode}`);
await page.screenshot({ path: `${OUT}/mobile-05-pause.png`, type: 'png' });
const resumeR = await rect('#btn-resume');
check('pause panel fits mobile landscape', inside(resumeR, vp), JSON.stringify(resumeR));
await page.tap('#btn-resume');
await sleep(450);
s = await state();
check('resume works on mobile', s.mode === 'playing', `mode=${s.mode}`);

// 8) Portrait rotate guard (resize viewport to portrait while touch)
await page.setViewportSize({ width: 412, height: 915 });
await sleep(400);
const rot = await page.evaluate(() => { const el = document.getElementById('rotate-overlay'); const cs = getComputedStyle(el); return { display: cs.display, visibility: cs.visibility, mode: window.__cinderfall.state().mode }; });
check('portrait shows rotate guard and pauses run', rot.display === 'flex' && rot.mode === 'paused', JSON.stringify(rot));
await page.screenshot({ path: `${OUT}/mobile-06-portrait.png`, type: 'png' });
await page.setViewportSize({ width: 915, height: 412 });
await sleep(400);
const rot2 = await page.evaluate(() => getComputedStyle(document.getElementById('rotate-overlay')).display);
check('landscape restores touch UI', rot2 === 'none', `display=${rot2}`);

// 9) Game over + retry on mobile
await page.tap('#btn-resume');
await sleep(350);
await page.evaluate(() => { window.__cinderfall.setScore(777); window.__cinderfall.damage(300); });
await sleep(1900);
s = await state();
check('mobile game over screen shows', s.mode === 'gameover' && await page.isVisible('#screen-gameover'), `mode=${s.mode}`);
const retryR = await rect('#btn-retry');
check('game over screen fits mobile landscape', inside(retryR, await viewport()), JSON.stringify(retryR));
await page.screenshot({ path: `${OUT}/mobile-07-gameover.png`, type: 'png' });
await page.tap('#btn-retry');
await sleep(700);
s = await state();
check('mobile retry restarts run', s.mode === 'playing' && s.score === 0 && s.health === 100, JSON.stringify({ mode: s.mode, score: s.score, hp: s.health }));

// 10) FPS sample on mobile emulation
const fps = await page.evaluate(() => new Promise((resolve) => {
  const g = window.__cinderfall.game;
  const arr = []; let last = performance.now();
  const tick = (now) => { arr.push(now - last); last = now; if (g.player.health < 40) g.player.health = 100; if (arr.length >= 70) resolve(1000 / (arr.reduce((a, b) => a + b, 0) / arr.length)); else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}));
check('mobile-emulated render keeps interactive frame rate', fps > 45, `fps=${fps.toFixed(1)}`);

check('no console errors on mobile', errors.length === 0, errors.slice(0, 3).join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.name).join('; '));
await browser.close();
process.exit(failed.length ? 1 : 0);

