import { chromium } from 'playwright-core';
import fs from 'node:fs';

const OUT = '.shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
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
const campaignStore = () => page.evaluate(() => JSON.parse(localStorage.getItem('cinderfall.campaign.v1') || 'null'));

await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await sleep(1300);

// ============================================================ menu & accessibility
check('menu shown after load', await page.isVisible('#screen-menu'), JSON.stringify((await state()).mode));
check('loading overlay hidden', !(await page.isVisible('#screen-loading')));
check('menu shows campaign CTA and classic Arena entry', (await page.isVisible('#btn-play')) && (await page.isVisible('#btn-arena')), await page.textContent('#btn-play-label'));
check('campaign CTA starts as GIOCA CAMPAGNA', (await page.textContent('#btn-play-label')).trim() === 'GIOCA CAMPAGNA');
const vpMeta = await page.getAttribute('meta[name="viewport"]', 'content');
check('viewport meta keeps accessibility zoom outside gameplay', !!vpMeta && !/user-scalable\s*=\s*no/i.test(vpMeta) && !/maximum-scale\s*=\s*1(\.0)?\b/i.test(vpMeta), vpMeta);
check('no playing/zoom classes on menu', await page.evaluate(() => !document.documentElement.classList.contains('is-playing') && !document.body.classList.contains('is-playing')));
const menuDbl = await page.evaluate(() => {
  const ev = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
  document.getElementById('screen-menu').dispatchEvent(ev);
  return ev.defaultPrevented;
});
check('double-click stays native (zoom allowed) on menu', menuDbl === false);
check('fullscreen chip available in menu', await page.isVisible('#btn-fullscreen'));
await page.click('#btn-controls');
await sleep(200);
const controlsText = await page.textContent('#controls-panel');
check('controls manual documents 3 weapons, fullscreen and mobile aim/fire', /Assault/i.test(controlsText) && /Shotgun/i.test(controlsText) && /Sniper/i.test(controlsText) && /Fullscreen/i.test(controlsText) && /MIRA/.test(controlsText));
await page.click('#btn-controls-close');
await sleep(150);
await page.screenshot({ path: `${OUT}/e2e-01-menu.jpg`, type: 'jpeg', quality: 82 });

// ============================================================ campaign start
await page.click('#btn-play');
await sleep(950);
let s = await state();
check('Play starts procedural campaign level 1', s.mode === 'playing' && s.gameMode === 'level' && s.level === 1 && s.theme === 'ember', JSON.stringify({ mode: s.mode, gameMode: s.gameMode, level: s.level, theme: s.theme }));
check('HUD visible, menu hidden, desktop touch controls hidden', (await page.isVisible('#hud')) && !(await page.isVisible('#screen-menu')) && !(await page.isVisible('#touch-controls')));
check('level HUD shows LIVELLO objective and stage counter', (await page.textContent('#hud-stage-label')).trim() === 'LIVELLO' && /ELIMINA|PORTALE/.test(await page.textContent('#hud-objective-text')) && (await page.textContent('#hud-wave-num')).trim().startsWith('01'));
const cp0 = await campaignStore();
check('campaign checkpoint autosaved at level start', !!cp0 && cp0.currentLevel === 1 && cp0.levelSeed === s.campaign.levelSeed && cp0.levelSeed > 0, JSON.stringify(cp0 && { currentLevel: cp0.currentLevel, seed: cp0.levelSeed }));
check('assault rifle equipped with 32-round magazine', s.weapon.id === 'assault' && s.weapon.name.includes('AR-9') && s.weapon.ammo === 32 && s.weapon.magazine === 32, `${s.weapon.name} ${s.weapon.ammo}/${s.weapon.magazine}`);
const level1Yaw = s.player.yaw;
const level1Start = s.start;
check('pointer lock or fallback look active', await page.evaluate(() => { const g = window.__cinderfall.game; return !!document.pointerLockElement || g.input.fallbackLook; }));
await sleep(600);
await page.screenshot({ path: `${OUT}/e2e-02-level1.jpg`, type: 'jpeg', quality: 80 });

// movement inside the generated level
const p0 = (await state()).player;
await page.keyboard.down('KeyW');
await sleep(520);
await page.keyboard.up('KeyW');
const p1 = (await state()).player;
const fx = -Math.sin(p0.yaw); const fz = -Math.cos(p0.yaw);
const movedForward = (p1.x - p0.x) * fx + (p1.z - p0.z) * fz;
check('W moves forward inside generated level', movedForward > 1.4, `forward=${movedForward.toFixed(2)}`);
const rx = Math.cos(p1.yaw); const rz = -Math.sin(p1.yaw);
await page.keyboard.down('KeyD');
await sleep(360);
await page.keyboard.up('KeyD');
const p2 = (await state()).player;
const movedRight = (p2.x - p1.x) * rx + (p2.z - p1.z) * rz;
check('D strafes right inside generated level', movedRight > 0.7, `right=${movedRight.toFixed(2)}`);

// mouse look (pointer-locked movement or fallback)
const lookBefore = (await state()).player;
await page.mouse.move(700, 450);
await page.mouse.move(810, 462, { steps: 6 });
await sleep(160);
let lookAfter = (await state()).player;
const lookDelta = Math.abs(lookAfter.yaw - lookBefore.yaw) + Math.abs(lookAfter.pitch - lookBefore.pitch);
check('mouse movement turns the camera', lookDelta > 0.03, `delta=${lookDelta.toFixed(3)}`);

// ============================================================ assault combat in campaign
await page.evaluate(({ x, z, yaw }) => {
  const g = window.__cinderfall.game;
  g.enemies.clear();
  g.levelGroupIndex = 0;
  g.levelGroupTimer = -1e9;
  g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0;
  g.player.yaw = yaw; g.player.pitch = 0;
  g.player.health = 100;
}, { x: level1Start.x, z: level1Start.z, yaw: level1Yaw });
await sleep(80);
{
  const fwdX = -Math.sin(level1Yaw); const fwdZ = -Math.cos(level1Yaw);
  await page.evaluate(({ x, z }) => window.__cinderfall.spawn('stalker', x, z), { x: level1Start.x + fwdX * 4.2, z: level1Start.z + fwdZ * 4.2 });
}
await sleep(1050);
await page.evaluate(({ yaw }) => { const g = window.__cinderfall.game; g.player.yaw = yaw; g.player.pitch = -0.04; g.player.recoilPitch = 0; g.player.recoilYaw = 0; }, { yaw: level1Yaw });
await page.mouse.down({ button: 'left' });
await sleep(620);
await page.mouse.up({ button: 'left' });
await sleep(120);
s = await state();
check('assault hold-fire spends several rounds automatically', s.weapon.ammo <= 27, `ammo=${s.weapon.ammo}`);
check('enemy killed with the assault rifle adds score & kills', s.kills >= 1 && s.score > 0, `kills=${s.kills} score=${s.score} ammo=${s.weapon.ammo}`);
await page.screenshot({ path: `${OUT}/e2e-03-combat.jpg`, type: 'jpeg', quality: 80 });

// reload R
await page.keyboard.press('KeyR');
await sleep(180);
s = await state();
check('R starts assault reload', s.weapon.reloading === true, `ammo=${s.weapon.ammo}`);
await sleep(1150);
s = await state();
check('assault reload completes to 32 rounds', !s.weapon.reloading && s.weapon.ammo === 32, `ammo=${s.weapon.ammo}`);

// ============================================================ campaign clear -> exit -> level complete
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; g.levelGroupTimer = 0; });
for (let i = 0; i < 45; i++) {
  s = await state();
  if (s.exitActive || s.mode !== 'playing') break;
  await page.evaluate(() => { window.__cinderfall.killAll(); window.__cinderfall.game.player.health = 100; });
  await sleep(900);
}
s = await state();
check('clearing every encounter activates the exit portal', s.exitActive === true && s.mode === 'playing', `exitActive=${s.exitActive} groups=${s.levelGroupIndex}/${s.levelGroups} kills=${s.kills}`);
check('objective switches to the portal with distance', /PORTALE/.test(await page.textContent('#hud-objective-text')) && /\d+\s?m/.test(await page.textContent('#hud-objective-dist')), `${await page.textContent('#hud-objective-text')} ${await page.textContent('#hud-objective-dist')}`);
await sleep(500);
await page.screenshot({ path: `${OUT}/e2e-04-exit.jpg`, type: 'jpeg', quality: 80 });
const scoreBeforeBonus = s.score;
await page.evaluate(() => { const st = window.__cinderfall.state(); window.__cinderfall.teleport(st.exit.x, st.exit.z); });
await sleep(600);
s = await state();
check('reaching the portal completes the level', s.mode === 'levelcomplete' && (await page.isVisible('#screen-levelcomplete')), `mode=${s.mode}`);
check('level complete shows title, bonus and next theme', /LIVELLO 01 COMPLETATO/.test(await page.textContent('#lc-title')) && /CRIPTA GLACIALE/.test(await page.textContent('#lc-next')) && /02/.test(await page.textContent('#lc-next')), await page.textContent('#lc-next'));
check('level bonus added to campaign total', s.score === scoreBeforeBonus + 300, `score=${s.score} before=${scoreBeforeBonus}`);
const cp1 = await campaignStore();
check('campaign autosaves next level, seed, best score and totals', cp1.currentLevel === 2 && cp1.unlockedLevel === 2 && cp1.levelSeed > 0 && cp1.levelSeed !== cp0.levelSeed && cp1.totalScore === s.score && cp1.bestLevelScores['1'] > 0, JSON.stringify({ level: cp1.currentLevel, total: cp1.totalScore, best: cp1.bestLevelScores }));
check('HUD toast cleared on level complete screen', !(await page.evaluate(() => document.getElementById('toast').classList.contains('is-visible'))));
await sleep(200);
await page.screenshot({ path: `${OUT}/e2e-05-levelcomplete.jpg`, type: 'jpeg', quality: 80 });

// ============================================================ next level + theme change + reload persistence
await page.click('#btn-next-level');
await sleep(1000);
s = await state();
check('Livello Successivo enters level 2 with frost theme', s.mode === 'playing' && s.level === 2 && s.theme === 'frost', `level=${s.level} theme=${s.theme}`);
check('campaign score carries over into next level', s.score === cp1.totalScore, `score=${s.score}`);
check('level 2 uses a fresh procedural seed saved as checkpoint', s.campaign.levelSeed === cp1.levelSeed && s.campaign.levelSeed !== cp0.levelSeed);
await page.screenshot({ path: `${OUT}/e2e-06-level2-frost.jpg`, type: 'jpeg', quality: 80 });

await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await sleep(1400);
check('menu after reload offers CONTINUA at checkpoint level', /CONTINUA/.test(await page.textContent('#btn-play-label')) && /02/.test(await page.textContent('#btn-play-label')) && /CRIPTA GLACIALE/.test(await page.textContent('#menu-progress-text')), `${await page.textContent('#btn-play-label')} | ${await page.textContent('#menu-progress-text')}`);
await page.click('#btn-play');
await sleep(950);
s = await state();
check('resuming campaign restores level 2 and same seed', s.mode === 'playing' && s.level === 2 && s.theme === 'frost' && s.campaign.levelSeed === cp1.levelSeed && s.score === cp1.totalScore, `level=${s.level} seed=${s.campaign.levelSeed}`);

// ============================================================ campaign death -> checkpoint game over -> retry
await page.evaluate(() => window.__cinderfall.damage(999));
await sleep(250);
s = await state();
check('lethal damage enters dying in campaign', s.mode === 'dying' || s.mode === 'gameover', `mode=${s.mode}`);
await sleep(1700);
s = await state();
check('campaign game over screen appears', s.mode === 'gameover' && (await page.isVisible('#screen-gameover')), `mode=${s.mode}`);
check('campaign game over shows level stage and checkpoint messaging', (await page.textContent('#go-stage-label')).trim() === 'LIVELLO' && (await page.textContent('#go-stage-val')).trim() === '02' && /RICOMINCIA LIVELLO/.test(await page.textContent('#btn-retry-label')) && /checkpoint/i.test(await page.textContent('#gameover-sub')), `${await page.textContent('#go-stage-label')} ${await page.textContent('#go-stage-val')} | ${await page.textContent('#gameover-sub')}`);
const cp2 = await campaignStore();
check('campaign checkpoint untouched by death', cp2.currentLevel === 2 && cp2.levelSeed === cp1.levelSeed && cp2.totalScore === cp1.totalScore, JSON.stringify({ level: cp2.currentLevel, total: cp2.totalScore }));
check('game over hides leftover toast', !(await page.evaluate(() => document.getElementById('toast').classList.contains('is-visible'))));
await page.screenshot({ path: `${OUT}/e2e-07-gameover-campaign.jpg`, type: 'jpeg', quality: 80 });
await page.click('#btn-retry');
await sleep(950);
s = await state();
check('Retry resumes the checkpoint level with full health', s.mode === 'playing' && s.level === 2 && s.theme === 'frost' && s.campaign.levelSeed === cp1.levelSeed && s.health === 100 && s.score === cp1.totalScore, JSON.stringify({ mode: s.mode, level: s.level, hp: s.health, score: s.score }));

// ============================================================ boss level generation (level 4)
await page.evaluate(() => window.__cinderfall.level(4));
await sleep(1000);
s = await state();
check('boss level 4 uses void theme and flags a boss encounter', s.mode === 'playing' && s.level === 4 && s.theme === 'void' && s.levelHasBoss === true, JSON.stringify({ level: s.level, theme: s.theme, boss: s.levelHasBoss, total: s.levelTotal }));
check('boss level HUD marks alpha stage', /04/.test(await page.textContent('#hud-wave-num')) && /α/.test(await page.textContent('#hud-wave-num')), await page.textContent('#hud-wave-num'));
await sleep(900);
await page.screenshot({ path: `${OUT}/e2e-08-level4-void.jpg`, type: 'jpeg', quality: 80 });

// ============================================================ pause, zoom guards, fullscreen (desktop)
await page.keyboard.press('Escape');
await sleep(350);
s = await state();
check('Escape pauses the run', s.mode === 'paused' && (await page.isVisible('#screen-pause')), `mode=${s.mode}`);
check('pause clears playing flags for accessibility zoom', await page.evaluate(() => !document.documentElement.classList.contains('is-playing') && !document.body.classList.contains('is-playing')));
const pauseDbl = await page.evaluate(() => {
  const ev = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
  document.querySelector('#screen-pause .panel').dispatchEvent(ev);
  return ev.defaultPrevented;
});
check('double-click is not blocked on pause overlay', pauseDbl === false);
const fsLabel = () => page.evaluate(() => Array.from(document.querySelectorAll('.btn-fullscreen-label')).map((e) => e.textContent).join('|'));
await page.click('#btn-fullscreen-pause');
await sleep(650);
let fsState = await page.evaluate(() => ({ active: window.__cinderfall.game.isFullscreenActive(), native: !!document.fullscreenElement, body: document.body.className, pressed: document.getElementById('btn-fullscreen-pause').getAttribute('aria-pressed') }));
check('pause fullscreen button enters fullscreen (API or fallback)', fsState.active === true && (fsState.native || /is-pseudo-fullscreen/.test(fsState.body)), JSON.stringify(fsState));
check('fullscreen label/aria reflect active state', /ESCI FULLSCREEN/.test(await fsLabel()) && fsState.pressed === 'true', await fsLabel());
await page.screenshot({ path: `${OUT}/e2e-09-pause-fs.jpg`, type: 'jpeg', quality: 80 });
await page.click('#btn-fullscreen-pause');
await sleep(600);
fsState = await page.evaluate(() => ({ active: window.__cinderfall.game.isFullscreenActive(), native: !!document.fullscreenElement, body: document.body.className, pressed: document.getElementById('btn-fullscreen-pause').getAttribute('aria-pressed') }));
check('second fullscreen press exits cleanly', fsState.active === false && !fsState.native && !/is-(pseudo-)?fullscreen/.test(fsState.body) && fsState.pressed === 'false', JSON.stringify(fsState));
check('fullscreen label resets to SCHERMO INTERO', /SCHERMO INTERO/.test(await fsLabel()), await fsLabel());
await page.click('#btn-resume');
await sleep(450);
s = await state();
check('Resume button returns to play', s.mode === 'playing' && !(await page.isVisible('#screen-pause')), `mode=${s.mode}`);

// zoom guards active only in gameplay
const zoomPlay = await page.evaluate(() => {
  const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
  document.getElementById('game-canvas').dispatchEvent(dbl);
  const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
  window.dispatchEvent(wheel);
  return { dbl: dbl.defaultPrevented, wheel: wheel.defaultPrevented, touchAction: getComputedStyle(document.documentElement).touchAction, playing: document.documentElement.classList.contains('is-playing') };
});
check('gameplay blocks zoom gestures and wheel scrolling', zoomPlay.dbl && zoomPlay.wheel && zoomPlay.touchAction === 'none' && zoomPlay.playing, JSON.stringify(zoomPlay));

// audio + quality toggles
await page.evaluate(() => document.getElementById('btn-hud-audio').click());
await sleep(140);
check('audio toggle flips muted state', await page.evaluate(() => document.body.classList.contains('is-muted')));
await page.evaluate(() => document.getElementById('btn-hud-audio').click());
await sleep(100);
await page.evaluate(() => window.__cinderfall.game.cycleQuality());
await sleep(250);
check('quality cycles from auto to high', (await state()).quality === 'high', `quality=${(await state()).quality}`);
await page.evaluate(() => { const g = window.__cinderfall.game; g.settings.quality = 'auto'; g.applyQualitySettings(true); g.ui.syncSettings(g.settings); });
await sleep(200);

// pause -> menu
await page.keyboard.press('Escape');
await sleep(300);
await page.click('#btn-menu-pause');
await sleep(500);
s = await state();
check('returning to menu works, CTA offers CONTINUA', s.mode === 'menu' && (await page.isVisible('#screen-menu')) && /CONTINUA/.test(await page.textContent('#btn-play-label')), await page.textContent('#btn-play-label'));

// ============================================================ Arena Infinita + 3 weapons
await page.click('#btn-arena');
await sleep(850);
s = await state();
check('ARENA INFINITA starts classic endless mode', s.mode === 'playing' && s.gameMode === 'arena' && s.theme === 'arena' && s.wave === 1 && s.weapon.id === 'assault', JSON.stringify({ mode: s.mode, gameMode: s.gameMode, wave: s.wave }));
check('Arena HUD uses ONDATA stage and hides level objective', (await page.textContent('#hud-stage-label')).trim() === 'ONDATA' && !(await page.isVisible('#hud-objective')));
check('Arena portal/arena scenery restored', s.exit === null && s.levelTotal === 0);
await sleep(700);
await page.screenshot({ path: `${OUT}/e2e-10-arena.jpg`, type: 'jpeg', quality: 80 });
// Freeze wave scheduling for deterministic weapon tests.
await page.evaluate(() => {
  const g = window.__cinderfall.game;
  g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0; g.waveState = 'cleared'; g.clearTimer = 999;
  g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0;
});
await page.mouse.move(700, 450);
await sleep(100);

// --- hold LMB + rotate camera simultaneously (assault)
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; g.player.pitch = 0; window.__cinderfall.look(0, 0); });
let pre = await state();
await page.mouse.down({ button: 'left' });
await sleep(140);
const firingDuring = await page.evaluate(() => window.__cinderfall.game.input.firing);
const ammoMid0 = (await state()).weapon.ammo;
for (let i = 1; i <= 9; i++) { await page.mouse.move(700 + i * 16, 450 + i * 2); await sleep(28); }
const midHold = await state();
await sleep(140);
await page.mouse.up({ button: 'left' });
await sleep(100);
let firingAfter = await page.evaluate(() => window.__cinderfall.game.input.firing);
s = await state();
check('holding LMB keeps firing continuously while rotating camera', firingDuring === true && firingAfter === false && midHold.weapon.ammo < pre.weapon.ammo && Math.abs(midHold.player.yaw - pre.player.yaw) > 0.05, JSON.stringify({ firingDuring, firingAfter, ammo: `${pre.weapon.ammo}->${midHold.weapon.ammo}`, yaw: `${pre.player.yaw.toFixed(2)}->${midHold.player.yaw.toFixed(2)}` }));
await page.evaluate(() => window.__cinderfall.game.weapons.startReload());
await sleep(1250);

// --- assault kill target
await page.evaluate(() => {
  const g = window.__cinderfall.game;
  g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; g.player.health = 100;
  g.enemies.clear(); window.__cinderfall.look(0, -0.03);
});
await sleep(60);
await page.evaluate(() => window.__cinderfall.spawn('stalker', 0, -6.4));
await sleep(1050);
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.pitch = -0.03; });
s = await state();
const k0 = s.kills;
await page.mouse.down({ button: 'left' });
await sleep(620);
await page.mouse.up({ button: 'left' });
await sleep(150);
s = await state();
check('assault rifle kills a target and scores', s.kills > k0 && s.weapon.ammo < 32, `kills=${s.kills} ammo=${s.weapon.ammo}`);
await page.screenshot({ path: `${OUT}/e2e-11-assault.jpg`, type: 'jpeg', quality: 80 });

// reload R
await page.keyboard.press('KeyR');
await sleep(180);
s = await state();
check('R triggers reload when magazine is not full', s.weapon.reloading || s.weapon.ammo === 32, `ammo=${s.weapon.ammo} reloading=${s.weapon.reloading}`);
await sleep(1250);
s = await state();
check('assault reload completes to 32', !s.weapon.reloading && s.weapon.ammo === 32, `ammo=${s.weapon.ammo}`);

// --- shotgun
await page.keyboard.press('Digit2');
await sleep(560);
s = await state();
check('2 switches to SG-12 Shotgun (6 regenerating shells)', s.weapon.id === 'shotgun' && s.weapon.name.includes('SG-12') && s.weapon.ammo === 6 && s.weapon.magazine === 6, `${s.weapon.name} ${s.weapon.ammo}/${s.weapon.magazine}`);
await page.evaluate(() => {
  const g = window.__cinderfall.game;
  g.enemies.clear(); g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; g.player.health = 100; window.__cinderfall.look(0, -0.04);
});
await sleep(80);
await page.evaluate(() => window.__cinderfall.spawn('stalker', 0, -4.4));
await sleep(1050);
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.pitch = -0.05; });
const sk0 = (await state()).kills;
await page.mouse.down({ button: 'left' });
await sleep(70);
await page.mouse.up({ button: 'left' });
await sleep(180);
s = await state();
check('shotgun fires one shell with an 8-pellet blast', s.weapon.ammo === 5, `ammo=${s.weapon.ammo}`);
check('close-range shotgun blast kills a stalker', s.kills > sk0, `kills=${s.kills} before=${sk0}`);
await page.screenshot({ path: `${OUT}/e2e-12-shotgun.jpg`, type: 'jpeg', quality: 80 });
await sleep(3050);
s = await state();
check('shotgun regenerates shells over time', s.weapon.ammo === 6, `ammo=${s.weapon.ammo}`);

// --- sniper
await page.keyboard.press('Digit3');
await sleep(560);
s = await state();
check('3 switches to SR-7 Sniper (5 rounds)', s.weapon.id === 'sniper' && s.weapon.name.includes('SR-7') && s.weapon.ammo === 5 && s.weapon.magazine === 5, `${s.weapon.name} ${s.weapon.ammo}/${s.weapon.magazine}`);
await page.mouse.down({ button: 'right' });
await sleep(520);
s = await state();
const scopeCss = await page.evaluate(() => ({ body: document.body.classList.contains('is-scoped'), opacity: getComputedStyle(document.getElementById('scope-overlay')).opacity, range: document.getElementById('scope-range').textContent }));
check('RMB scopes sniper: 4.5x overlay and ~26° FOV', s.scoped === true && s.fov < 30 && scopeCss.body && Number(scopeCss.opacity) > 0.95, `fov=${s.fov.toFixed(1)} scoped=${s.scoped} opacity=${scopeCss.opacity} range=${scopeCss.range}`);
await page.screenshot({ path: `${OUT}/e2e-13-sniper-scope.jpg`, type: 'jpeg', quality: 80 });
await page.mouse.up({ button: 'right' });
await sleep(420);
s = await state();
check('releasing RMB exits scope and restores FOV', s.scoped === false && s.fov > 60 && !(await page.evaluate(() => document.body.classList.contains('is-scoped'))), `fov=${s.fov.toFixed(1)}`);

// sniper pierce: one shot passes through 2 aligned enemies (1 extra pierce), third untouched
await page.evaluate(() => {
  const g = window.__cinderfall.game;
  g.enemies.clear(); g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; g.player.health = 100; window.__cinderfall.look(0, 0);
});
await sleep(80);
await page.evaluate(() => {
  window.__cinderfall.spawn('stalker', 0, -6.0);
  window.__cinderfall.spawn('stalker', 0, -8.2);
  window.__cinderfall.spawn('stalker', 0, -10.5);
});
await sleep(1080);
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; window.__cinderfall.look(0, -0.04); });
const pk0 = (await state()).kills;
await page.mouse.down({ button: 'left' });
await sleep(50);
await page.mouse.up({ button: 'left' });
await sleep(380);
s = await state();
check('sniper shot pierces two aligned enemies (and stops before the third)', s.kills - pk0 === 2 && s.alive === 1 && s.weapon.ammo === 4, `kills+${s.kills - pk0} alive=${s.alive} ammo=${s.weapon.ammo}`);
await page.screenshot({ path: `${OUT}/e2e-14-sniper-pierce.jpg`, type: 'jpeg', quality: 80 });
await page.keyboard.press('KeyR');
await sleep(200);
s = await state();
check('R starts sniper reload', s.weapon.reloading === true, `ammo=${s.weapon.ammo}`);
await sleep(1750);
s = await state();
check('sniper reload completes after ~1.6s', !s.weapon.reloading && s.weapon.ammo === 5, `ammo=${s.weapon.ammo}`);

// immediate weapon cycling + HUD tabs
await page.keyboard.press('KeyQ');
await sleep(540);
s = await state();
check('Q cycles Sniper -> Assault immediately', s.weapon.id === 'assault', `weapon=${s.weapon.id}`);
const activeTab = await page.evaluate(() => document.querySelector('.weapon-tab.is-active')?.getAttribute('data-weapon'));
check('HUD weapon tab follows active weapon', activeTab === 'assault', `tab=${activeTab}`);
await page.keyboard.press('Digit2');
await sleep(540);
s = await state();
check('Digit2 switches again to Shotgun', s.weapon.id === 'shotgun', `weapon=${s.weapon.id}`);
await page.keyboard.press('Digit1');
await sleep(540);
s = await state();
check('Digit1 switches back to Assault', s.weapon.id === 'assault', `weapon=${s.weapon.id}`);

// dash
const db = (await state()).player;
await page.keyboard.down('KeyS');
await sleep(30);
await page.keyboard.press('ShiftLeft');
await sleep(170);
await page.keyboard.up('KeyS');
await sleep(90);
const ds = await state();
const dashMoved = Math.hypot(ds.player.x - db.x, ds.player.z - db.z);
check('Shift dashes (cooldown engaged and position moved)', ds.dash < 1 && dashMoved > 0.9, `moved=${dashMoved.toFixed(2)} dash=${ds.dash}`);

// pause / resume
await page.keyboard.press('Escape');
await sleep(320);
s = await state();
check('Escape pauses Arena', s.mode === 'paused' && (await page.isVisible('#screen-pause')), `mode=${s.mode}`);
await page.click('#btn-resume');
await sleep(420);
s = await state();
check('Resume returns to Arena combat', s.mode === 'playing', `mode=${s.mode}`);

// ============================================================ Arena game over, records, retry, wave 2, menu
await page.evaluate(() => { window.__cinderfall.setScore(4321); window.__cinderfall.damage(999); });
await sleep(300);
s = await state();
check('Arena lethal damage enters dying', s.mode === 'dying' || s.mode === 'gameover', `mode=${s.mode}`);
await sleep(1750);
s = await state();
check('Arena game over overlay appears', s.mode === 'gameover' && (await page.isVisible('#screen-gameover')), `mode=${s.mode}`);
check('Arena game over shows ONDATA stage and 4321 score', (await page.textContent('#go-stage-label')).trim() === 'ONDATA' && (await page.textContent('#go-score')).replace(/\D/g, '') === '4321' && /RICOMINCIA/.test(await page.textContent('#btn-retry-label')), `${await page.textContent('#go-stage-label')} ${await page.textContent('#go-score')} | ${await page.textContent('#btn-retry-label')}`);
const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('cinderfall.records.v1') || '{}'));
check('Arena highscore persisted to localStorage', rec.highScore === 4321, JSON.stringify(rec));
await page.screenshot({ path: `${OUT}/e2e-15-gameover-arena.jpg`, type: 'jpeg', quality: 80 });
await page.click('#btn-retry');
await sleep(850);
s = await state();
check('Retry restarts clean Arena run', s.mode === 'playing' && s.gameMode === 'arena' && s.score === 0 && s.health === 100 && s.wave === 1, JSON.stringify({ mode: s.mode, gameMode: s.gameMode, wave: s.wave, score: s.score, hp: s.health }));

// wave progression
await page.evaluate(() => { const g = window.__cinderfall.game; g.player.x = 0; g.player.z = 0; g.player.vx = 0; g.player.vz = 0; });
await page.waitForFunction(() => { const st = window.__cinderfall.state(); return st.alive > 0 || st.queued === 0; }, null, { timeout: 8000 });
for (let i = 0; i < 90; i++) {
  s = await state();
  if (s.waveState === 'cleared' || s.wave >= 2) break;
  await page.evaluate(() => { window.__cinderfall.killAll(); window.__cinderfall.game.player.health = 100; });
  await sleep(220);
}
s = await state();
check('Arena wave 1 can be cleared via kills', s.waveState === 'cleared' || s.wave >= 2, `state=${s.waveState} wave=${s.wave} score=${s.score}`);
await page.waitForFunction(() => window.__cinderfall.state().wave >= 2, null, { timeout: 8000 });
s = await state();
check('Arena wave 2 begins automatically with new composition', s.wave === 2 && s.waveState === 'combat' && s.wavePlan.total === 7, JSON.stringify(s.wavePlan));
await page.screenshot({ path: `${OUT}/e2e-16-wave2.jpg`, type: 'jpeg', quality: 80 });

await page.keyboard.press('Escape');
await sleep(300);
await page.click('#btn-menu-pause');
await sleep(500);
s = await state();
check('Pause -> Menu returns to main menu', s.mode === 'menu' && (await page.isVisible('#screen-menu')), `mode=${s.mode}`);
check('menu shows stored Arena highscore', (await page.textContent('#menu-highscore')).replace(/\D/g, '') === '4321', await page.textContent('#menu-highscore'));
check('campaign progress preserved after Arena session', /CONTINUA/.test(await page.textContent('#btn-play-label')), await page.textContent('#btn-play-label'));

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.name).join('; '));
await browser.close();
process.exit(failed.length ? 1 : 0);
