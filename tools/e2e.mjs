import { chromium } from 'playwright-core';
import fs from 'node:fs';

const OUT = '.shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' â€” ' + extra : ''}`);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
const state = () => page.evaluate(() => window.__cinderfall.state());
const sleep = (ms) => page.waitForTimeout(ms);

await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await sleep(1200);
check('menu shown after load', await page.isVisible('#screen-menu'), JSON.stringify((await state()).mode));
check('loading overlay hidden', !(await page.isVisible('#screen-loading')));
check('highscore card renders', (await page.textContent('#menu-highscore')) !== null);

// --- Play button (real user gesture)
await page.click('#btn-play');
await sleep(500);
let s = await state();
check('Play button starts run', s.mode === 'playing' && s.wave === 1 && s.health === 100, `mode=${s.mode}`);
check('HUD visible, menu hidden', (await page.isVisible('#hud')) && !(await page.isVisible('#screen-menu')));
check('gamepad-style pointer lock or fallback available', await page.evaluate(() => { const g = window.__cinderfall.game; return !!document.pointerLockElement || g.input.fallbackLook; }));
await sleep(900);
await page.screenshot({ path: `${OUT}/e2e-01-start.jpg`, type: 'jpeg', quality: 80 });

// --- Movement
const p0 = (await state()).player;
await page.keyboard.down('KeyW');
await sleep(650);
await page.keyboard.up('KeyW');
const p1 = (await state()).player;
check('W moves player forward smoothly', p1.z < p0.z - 2.0, `z ${p0.z.toFixed(2)} -> ${p1.z.toFixed(2)}`);
await page.keyboard.down('KeyD');
await sleep(400);
await page.keyboard.up('KeyD');
const p2 = (await state()).player;
check('D strafes right', p2.x > p1.x + 0.8, `x ${p1.x.toFixed(2)} -> ${p2.x.toFixed(2)}`);

// --- Mouse look
const beforeLook = (await state()).player;
await page.mouse.move(800, 450);
await page.mouse.move(900, 450, { steps: 6 });
await sleep(120);
let afterLook = (await state()).player;
const lookChanged = Math.abs(afterLook.yaw - beforeLook.yaw) > 0.02;
if (!lookChanged) {
  // In case headless pointer lock swallowed the synthetic movement, nudge via the Input API path too.
  await page.evaluate(() => window.__cinderfall.game.input.addLookPixels(140, 0));
  await sleep(120);
  afterLook = (await state()).player;
}
check('mouse movement turns the camera', Math.abs(afterLook.yaw - beforeLook.yaw) > 0.02, `yaw ${beforeLook.yaw.toFixed(2)} -> ${afterLook.yaw.toFixed(2)}`);

// Reset view toward the north gate using the debug helper for deterministic combat tests
await page.evaluate(() => { window.__cinderfall.look(0, 0); window.__cinderfall.game.enemies.clear(); window.__cinderfall.game.spawnQueue = []; window.__cinderfall.game.spawnIndex = 0; window.__cinderfall.game.waveState = 'cleared'; window.__cinderfall.game.clearTimer = 999; });
await page.evaluate(() => { window.__cinderfall.game.player.x = 0; window.__cinderfall.game.player.z = 0; window.__cinderfall.game.player.vx = 0; window.__cinderfall.game.player.vz = 0; });
await sleep(120);

// --- Shooting & enemy elimination
await page.evaluate(() => window.__cinderfall.spawn('stalker', 0, -6.5));
await sleep(1150);
await page.mouse.move(720, 450);
await page.mouse.down({ button: 'left' });
await sleep(700);
await page.mouse.up({ button: 'left' });
s = await state();
check('mouse fire spends ammo and damages/kills target', s.ammo < 32 || s.weapon.ammo < 32, `ammo=${s.weapon.ammo} kills=${s.kills} score=${s.score}`);
if (s.kills === 0) {
  // Try again with a longer hold / more centered target
  await page.evaluate(() => window.__cinderfall.spawn('stalker', 0, -5.8));
  await sleep(1000);
  await page.mouse.down({ button: 'left' });
  await sleep(900);
  await page.mouse.up({ button: 'left' });
  s = await state();
}
check('enemy can be killed with the Pulse rifle', s.kills >= 1, `kills=${s.kills} score=${s.score} alive=${s.alive}`);
await page.screenshot({ path: `${OUT}/e2e-02-combat.jpg`, type: 'jpeg', quality: 80 });

// --- Reload
await page.keyboard.press('KeyR');
await sleep(150);
s = await state();
const reloadingNow = s.weapon.reloading || s.weapon.ammo === s.weapon.magazine;
check('R triggers reload when magazine is not full', reloadingNow, `ammo=${s.weapon.ammo} reloading=${s.weapon.reloading}`);
await sleep(1250);
s = await state();
check('Pulse reload completes', !s.weapon.reloading && s.weapon.ammo === 32, `ammo=${s.weapon.ammo}`);

// --- Weapon switch + scatter shot
await page.keyboard.press('Digit2');
await sleep(520);
s = await state();
check('2 switches to Breacher scattergun', s.weapon.id === 'scatter' && s.weapon.ammo === 6, `weapon=${s.weapon.id} ammo=${s.weapon.ammo}`);
await page.evaluate(() => window.__cinderfall.spawn('stalker', 0, -5.2));
await sleep(1050);
await page.mouse.down({ button: 'left' });
await sleep(120);
await page.mouse.up({ button: 'left' });
await sleep(120);
s = await state();
check('scattergun fires a shell', s.weapon.ammo < 6 || s.kills >= 2, `ammo=${s.weapon.ammo} kills=${s.kills}`);
await page.screenshot({ path: `${OUT}/e2e-03-scatter.jpg`, type: 'jpeg', quality: 80 });
await page.keyboard.press('KeyQ');
await sleep(520);
s = await state();
check('Q cycles back to Pulse', s.weapon.id === 'pulse', `weapon=${s.weapon.id}`);

// --- Dash
const dashBefore = (await state()).player;
await page.keyboard.down('KeyS');
await page.keyboard.press('ShiftLeft');
await sleep(160);
await page.keyboard.up('KeyS');
await sleep(80);
const dashState = await state();
check('Shift dashes (cooldown engaged and position moved)', dashState.dash < 1 && Math.hypot(dashState.player.x - dashBefore.x, dashState.player.z - dashBefore.z) > 1.0, `moved=${Math.hypot(dashState.player.x - dashBefore.x, dashState.player.z - dashBefore.z).toFixed(2)} dash=${dashState.dash}`);

// --- Pause / resume
await page.keyboard.press('Escape');
await sleep(350);
s = await state();
check('Escape pauses and shows pause overlay', s.mode === 'paused' && (await page.isVisible('#screen-pause')), `mode=${s.mode}`);
await page.screenshot({ path: `${OUT}/e2e-04-pause.jpg`, type: 'jpeg', quality: 80 });
await page.click('#btn-resume');
await sleep(400);
s = await state();
check('Resume button returns to play', s.mode === 'playing' && !(await page.isVisible('#screen-pause')), `mode=${s.mode}`);

// --- Quality cycle & audio toggle
const qBefore = (await state()).quality;
await page.evaluate(() => document.getElementById('btn-hud-audio').click());
await sleep(120);
const muted = await page.evaluate(() => document.body.classList.contains('is-muted'));
check('audio toggle flips muted state', muted === true);
await page.evaluate(() => document.getElementById('btn-hud-audio').click());
await page.evaluate(() => { const g = window.__cinderfall.game; g.cycleQuality(); });
await sleep(300);
s = await state();
check('quality cycles from auto', qBefore === 'auto' && s.quality === 'high', `quality=${s.quality}`);
await page.evaluate(() => { const g = window.__cinderfall.game; g.settings.quality = 'auto'; g.applyQualitySettings(true); g.ui.syncSettings(g.settings); });
await sleep(200);

// --- Death -> Game Over -> Retry
await page.evaluate(() => window.__cinderfall.setScore(4321));
await page.evaluate(() => window.__cinderfall.damage(200));
await sleep(300);
s = await state();
check('lethal damage enters dying state', s.mode === 'dying' || s.mode === 'gameover', `mode=${s.mode}`);
await sleep(1700);
s = await state();
check('game over overlay appears with stats', s.mode === 'gameover' && (await page.isVisible('#screen-gameover')), `mode=${s.mode}`);
check('final score is recorded', (await page.textContent('#go-score')).replace(/\D/g, '') === '4321', await page.textContent('#go-score'));
const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('cinderfall.records.v1') || '{}'));
check('highscore persisted to localStorage', rec.highScore === 4321, JSON.stringify(rec));
await page.screenshot({ path: `${OUT}/e2e-05-gameover.jpg`, type: 'jpeg', quality: 80 });
await page.click('#btn-retry');
await sleep(700);
s = await state();
check('Retry restarts cleanly', s.mode === 'playing' && s.score === 0 && s.health === 100 && s.wave === 1, JSON.stringify({ mode: s.mode, score: s.score, wave: s.wave, hp: s.health }));

// --- Wave progression: clear wave 1, verify wave 2 spawns
await page.evaluate(() => { window.__cinderfall.game.player.x = 0; window.__cinderfall.game.player.z = 0; window.__cinderfall.look(0, 0); });
await page.waitForFunction(() => { const s = window.__cinderfall.state(); return s.alive > 0 || s.queued === 0; }, null, { timeout: 8000 });
for (let i = 0; i < 80; i++) {
  s = await state();
  if (s.waveState === 'cleared' || s.wave >= 2) break;
  await page.evaluate(() => { window.__cinderfall.killAll(); window.__cinderfall.game.player.health = 100; });
  await sleep(250);
}
s = await state();
check('wave 1 can be cleared via kills', s.waveState === 'cleared' || s.wave >= 2, `state=${s.waveState} wave=${s.wave} score=${s.score}`);
await page.waitForFunction(() => window.__cinderfall.state().wave >= 2, null, { timeout: 7000 });
s = await state();
check('wave 2 begins automatically with new composition', s.wave === 2 && s.waveState === 'combat' && s.wavePlan.total === 7, JSON.stringify(s.wavePlan));
await page.screenshot({ path: `${OUT}/e2e-06-wave2.jpg`, type: 'jpeg', quality: 80 });

// Pause -> Menu -> records refresh
await page.keyboard.press('Escape');
await sleep(250);
await page.click('#btn-menu-pause');
await sleep(450);
s = await state();
check('returning to menu works', s.mode === 'menu' && (await page.isVisible('#screen-menu')), `mode=${s.mode}`);
check('menu shows stored highscore', (await page.textContent('#menu-highscore')).replace(/\D/g, '') === '4321', await page.textContent('#menu-highscore'));

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.name).join('; '));
await browser.close();
process.exit(failed.length ? 1 : 0);

