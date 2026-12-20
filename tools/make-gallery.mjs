import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});

/**
 * Places enemies in front of the start room along the start-facing direction, waits until their
 * spawn-in animation finishes (so they are visible/active), then freezes AI for a crisp shot.
 */
async function spawnFrozen(page, enemies, opts = {}) {
  await page.evaluate(({ enemies }) => {
    const g = window.__cinderfall.game;
    if (window.__galleryOrig) { g.enemies.update = window.__galleryOrig.enemyUpdate; g.projectiles.update = window.__galleryOrig.projUpdate; }
    g.enemies.clear(); g.enemies.flushDead();
    g.input.firing = false; g.input.aiming = false; g.input.releaseAll();
    g.levelGroupIndex = 0; g.levelGroupTimer = -1e9;
    g.ui.clearWaveBanner();
    const toast = document.getElementById('toast'); if (toast) toast.classList.remove('is-visible');
    const st = g.levelPlan.start;
    g.player.x = st.x; g.player.z = st.z; g.player.vx = 0; g.player.vz = 0;
    g.player.yaw = st.yaw; g.player.pitch = 0; g.player.health = 100;
    g.player.recoilPitch = 0; g.player.recoilYaw = 0;
    const fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), rx = Math.cos(st.yaw), rz = -Math.sin(st.yaw);
    for (const e of enemies) {
      window.__cinderfall.spawn(e.kind, st.x + fx * e.ahead + rx * e.side, st.z + fz * e.ahead + rz * e.side, !!e.boss);
    }
  }, { enemies });
  await page.waitForFunction((n) => {
    const g = window.__cinderfall.game;
    return g.enemies.enemies.filter((e) => e.alive && e.state === 'active').length >= n;
  }, enemies.length, { timeout: 6000 });
  await page.evaluate(({ pitch }) => {
    const g = window.__cinderfall.game;
    g.enemies.update = () => {};
    g.projectiles.update = () => {};
    g.player.health = 100; g.player.recoilPitch = 0; g.player.recoilYaw = 0;
    if (pitch !== undefined) g.player.pitch = pitch;
    g.ui.clearWaveBanner();
  }, { pitch: opts.pitch });
  await page.waitForTimeout(140);
}

async function stageLevel(page, level, enemies, opts = {}) {
  await page.evaluate((lv) => { window.__cinderfall.level(lv); }, level);
  await page.waitForTimeout(1450);
  await spawnFrozen(page, enemies, opts);
}

async function startFiring(page, ms = 85) {
  await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; g.input.firing = true; });
  await page.waitForTimeout(ms);
}

// ---------- desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await page.waitForTimeout(2300);
  await page.screenshot({ path: path.join(OUT, 'menu.jpg'), type: 'jpeg', quality: 88 });

  // Settings modal + WYSIWYG HUD editor.
  await page.click('#btn-settings');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, 'settings.jpg'), type: 'jpeg', quality: 88 });
  await page.click('#btn-open-layout');
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(OUT, 'layout-editor.jpg'), type: 'jpeg', quality: 88 });
  await page.click('#btn-layout-done');
  await page.waitForTimeout(350);
  await page.click('#btn-settings-close');
  await page.waitForTimeout(300);

  // Interactive tutorial (first run) then enter the campaign.
  await page.click('#btn-play');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'tutorial.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { const g = window.__cinderfall.game; g.setSetting('tutorialDone', true); window.__cinderfall.skipTutorial(); });
  await page.waitForTimeout(1700);
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    window.__galleryOrig = { enemyUpdate: g.enemies.update, projUpdate: g.projectiles.update };
  });
  await stageLevel(page, 1, [
    { kind: 'stalker', ahead: 4.0, side: -0.95 },
    { kind: 'stalker', ahead: 4.5, side: 1.0 },
    { kind: 'stalker', ahead: 5.6, side: 0.05 },
  ], { pitch: -0.035 });
  await startFiring(page);
  await page.screenshot({ path: path.join(OUT, 'gameplay.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { window.__cinderfall.game.input.firing = false; });
  await page.waitForTimeout(200);

  // Level clear -> level complete overlay (prettied stats).
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.enemies.flushDead();
    g.kills = 12; g.critHits = 9; g.maxCombo = 4;
    g.score = g.levelStartScore + 2480;
    g.levelGroupIndex = g.levelPlan.spawnGroups.length;
  });
  await page.waitForTimeout(320);
  await page.evaluate(() => { const st = window.__cinderfall.state(); window.__cinderfall.teleport(st.exit.x, st.exit.z); });
  await page.waitForTimeout(700);
  await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('is-visible'); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'levelcomplete.jpg'), type: 'jpeg', quality: 88 });

  // Level 2 — Frost theme.
  await stageLevel(page, 2, [
    { kind: 'stalker', ahead: 4.4, side: -1.05 },
    { kind: 'warden', ahead: 6.4, side: 0.85 },
    { kind: 'stalker', ahead: 5.6, side: 0.1 },
  ], { pitch: -0.03 });
  await page.evaluate(() => { window.__cinderfall.game.weapons.switchTo('assault'); });
  await page.waitForTimeout(500);
  await startFiring(page, 65);
  await page.screenshot({ path: path.join(OUT, 'theme-frost.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { window.__cinderfall.game.input.firing = false; });
  await page.waitForTimeout(220);

  // Sniper scope on the same frost corridor (frozen targets aligned along the corridor).
  await spawnFrozen(page, [
    { kind: 'stalker', ahead: 5.2, side: 0.25 },
    { kind: 'warden', ahead: 7.2, side: -0.7 },
    { kind: 'stalker', ahead: 8.4, side: 0.5 },
  ], { pitch: 0.01 });
  await page.evaluate(() => { window.__cinderfall.game.weapons.switchTo('sniper'); });
  await page.waitForTimeout(620);
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.aiming = true; g.player.health = 100; });
  await page.waitForTimeout(850);
  await page.screenshot({ path: path.join(OUT, 'sniper.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { window.__cinderfall.game.input.aiming = false; });
  await page.waitForTimeout(200);

  // Level 3 — Verdant theme.
  await stageLevel(page, 3, [
    { kind: 'stalker', ahead: 4.3, side: -1.1 },
    { kind: 'warden', ahead: 6.0, side: 0.95 },
    { kind: 'stalker', ahead: 5.2, side: 0.15 },
  ], { pitch: -0.03 });
  await page.evaluate(() => { window.__cinderfall.game.weapons.switchTo('assault'); });
  await page.waitForTimeout(500);
  await startFiring(page, 65);
  await page.screenshot({ path: path.join(OUT, 'theme-verdant.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { window.__cinderfall.game.input.firing = false; });
  await page.waitForTimeout(220);

  // Level 4 — Void boss encounter.
  await stageLevel(page, 4, [
    { kind: 'colossus', ahead: 5.9, side: 0.0, boss: true },
    { kind: 'stalker', ahead: 4.1, side: -1.2 },
    { kind: 'stalker', ahead: 4.35, side: 1.2 },
    { kind: 'warden', ahead: 7.2, side: -1.8 },
  ], { pitch: -0.015 });
  await startFiring(page, 85);
  await page.screenshot({ path: path.join(OUT, 'boss.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.firing = false; g.input.releaseAll(); });

  // Pause overlay.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, 'pause.jpg'), type: 'jpeg', quality: 88 });
  await page.click('#btn-resume');
  await page.waitForTimeout(400);

  // Campaign game over.
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.enemies.flushDead();
    g.kills = 14; g.critHits = 11; g.maxCombo = 5;
    g.score = g.levelStartScore + 3210;
    window.__cinderfall.damage(400);
  });
  await page.waitForTimeout(2100);
  await page.screenshot({ path: path.join(OUT, 'gameover.jpg'), type: 'jpeg', quality: 88 });

  // Arena Infinita tableau.
  await page.click('#btn-menu-gameover');
  await page.waitForTimeout(700);
  await page.click('#btn-arena');
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.update = window.__galleryOrig.enemyUpdate;
    g.projectiles.update = window.__galleryOrig.projUpdate;
    g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0; g.waveState = 'cleared'; g.clearTimer = 999;
    g.ui.clearWaveBanner();
    const t = document.getElementById('toast'); if (t) t.classList.remove('is-visible');
    g.player.x = 0; g.player.z = 1.4; g.player.vx = 0; g.player.vz = 0; g.player.yaw = 0; g.player.pitch = -0.035; g.player.health = 100;
    window.__cinderfall.spawn('stalker', -4.4, -8.2);
    window.__cinderfall.spawn('stalker', -2.1, -9.8);
    window.__cinderfall.spawn('warden', 0.5, -12.2);
    window.__cinderfall.spawn('colossus', 4.4, -10.0);
  });
  await page.waitForFunction(() => window.__cinderfall.game.enemies.enemies.filter((e) => e.alive && e.state === 'active').length >= 4, null, { timeout: 6000 });
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.update = () => {}; g.projectiles.update = () => {};
    g.ui.clearWaveBanner(); g.player.health = 100; g.player.pitch = -0.035;
  });
  await page.waitForTimeout(140);
  await startFiring(page, 65);
  await page.screenshot({ path: path.join(OUT, 'arena.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { window.__cinderfall.game.input.firing = false; });
  console.log('desktop gallery errors:', errs.length, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

// ---------- mobile
{
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto(BASE + '?touch=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await page.waitForTimeout(2300);
  await page.screenshot({ path: path.join(OUT, 'mobile-menu.png'), type: 'png' });
  // Settings + layout editor on touch (default 7-control layout).
  await page.evaluate(() => window.__cinderfall.game.setSetting('tutorialDone', true));
  await page.tap('#btn-settings');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'mobile-settings.png'), type: 'png' });
  await page.tap('#btn-open-layout');
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(OUT, 'mobile-layout.png'), type: 'png' });
  await page.tap('#btn-layout-done');
  await page.waitForTimeout(350);
  await page.tap('#btn-settings-close');
  await page.waitForTimeout(300);
  await page.tap('#btn-play');
  await page.waitForTimeout(1900);
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    window.__galleryOrig = { enemyUpdate: g.enemies.update, projUpdate: g.projectiles.update };
  });
  await stageLevel(page, 1, [
    { kind: 'stalker', ahead: 4.0, side: -0.9 },
    { kind: 'stalker', ahead: 4.5, side: 0.95 },
    { kind: 'stalker', ahead: 5.5, side: 0.05 },
  ], { pitch: -0.035 });
  await startFiring(page, 85);
  await page.screenshot({ path: path.join(OUT, 'mobile-gameplay.png'), type: 'png' });
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.firing = false; g.input.releaseAll(); });
  await page.waitForTimeout(220);

  // Mobile sniper scope (Frost, touch HUD).
  await stageLevel(page, 2, [
    { kind: 'stalker', ahead: 5.2, side: 0.25 },
    { kind: 'warden', ahead: 7.2, side: -0.7 },
    { kind: 'stalker', ahead: 8.4, side: 0.5 },
  ], { pitch: 0.01 });
  await page.evaluate(() => { window.__cinderfall.game.weapons.switchTo('sniper'); });
  await page.waitForTimeout(620);
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.aiming = true; g.player.health = 100; });
  await page.waitForTimeout(850);
  await page.screenshot({ path: path.join(OUT, 'mobile-scope.png'), type: 'png' });
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.aiming = false; g.input.releaseAll(); });
  console.log('mobile gallery errors:', errs.length, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();
console.log('GALLERY DONE', fs.readdirSync(OUT));
