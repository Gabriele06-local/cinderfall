import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});

// ---------- desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await page.waitForTimeout(1900);
  await page.screenshot({ path: path.join(OUT, 'menu.jpg'), type: 'jpeg', quality: 88 });

  // Start and prepare a clean combat tableau
  await page.click('#btn-play');
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0; g.waveState = 'cleared'; g.clearTimer = 999;
    g.ui.clearWaveBanner();
    g.player.x = 0; g.player.z = 1.2; g.player.vx = 0; g.player.vz = 0; g.player.yaw = 0; g.player.pitch = -0.035;
    window.__cinderfall.spawn('stalker', -4.4, -8.6);
    window.__cinderfall.spawn('stalker', -2.2, -10.2);
    window.__cinderfall.spawn('warden', 0.4, -12.6);
    window.__cinderfall.spawn('colossus', 4.4, -10.4);
  });
  await page.waitForTimeout(1050);
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.firing = true; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, 'gameplay.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { const g = window.__cinderfall.game; g.input.firing = false; });
  await page.waitForTimeout(300);

  // Boss health bar / alpha shot
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.input.firing = false;
    g.waveNumber = 5; g.wavePlan.total = 17; g.wavePlan.hasBoss = true;
    g.ui.setWave(5, 4, 17, true);
    g.player.x = 0; g.player.z = 10.5; g.player.yaw = 0.06; g.player.pitch = -0.02;
    window.__cinderfall.spawn('colossus', 0.8, -2.8, true);
    window.__cinderfall.spawn('warden', -4.8, -6.0);
    window.__cinderfall.spawn('stalker', 3.6, -2.4);
    window.__cinderfall.spawn('stalker', -2.2, -1.8);
  });
  await page.waitForTimeout(1700);
  await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; });
  await page.screenshot({ path: path.join(OUT, 'boss.jpg'), type: 'jpeg', quality: 88 });

  // Pause + game over overlays
  await page.keyboard.press('Escape');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, 'pause.jpg'), type: 'jpeg', quality: 88 });
  await page.click('#btn-resume');
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.waveNumber = 5; g.kills = 31; g.critHits = 17; g.maxCombo = 6;
    g.ui.setCombo(1, false, 0); g.ui.setBoss(false, 0);
    window.__cinderfall.setScore(12480);
    window.__cinderfall.damage(300);
  });
  await page.waitForTimeout(1900);
  await page.screenshot({ path: path.join(OUT, 'gameover.jpg'), type: 'jpeg', quality: 88 });
  await ctx.close();
}

// ---------- mobile
{
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:5173/?touch=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(OUT, 'mobile-menu.png'), type: 'png' });
  await page.tap('#btn-play');
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0; g.waveState = 'cleared'; g.clearTimer = 999;
    g.ui.clearWaveBanner();
    g.player.x = 0; g.player.z = 10.8; g.player.yaw = 0.05; g.player.pitch = -0.03;
    window.__cinderfall.spawn('colossus', 0.8, -2.6, true);
    window.__cinderfall.spawn('warden', -4.8, -5.6);
    window.__cinderfall.spawn('stalker', 3.6, -2.6);
  });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; });
  await page.screenshot({ path: path.join(OUT, 'mobile-gameplay.png'), type: 'png' });
  await ctx.close();
}

await browser.close();
console.log('GALLERY DONE', fs.readdirSync(OUT));
