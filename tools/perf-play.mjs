import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await page.waitForTimeout(1000);
console.log('BOOT', await page.evaluate(() => { const s = window.__cinderfall.state(); return JSON.stringify({ preset: s.preset, mode: s.mode, gpu: s.gpuTier, dpr: s.dpr, adaptiveStep: s.adaptiveStep }); }));
await page.evaluate(() => {
  const g = window.__cinderfall.game;
  window.__cinderfall.start();
  g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0;
  for (let i = 0; i < 4; i++) g.debugSpawn('stalker', -6 + i * 3, -8 - (i % 2) * 3);
  for (let i = 0; i < 3; i++) g.debugSpawn('warden', -6 + i * 5, -12);
  g.debugSpawn('colossus', 3, -10);
  // keep the simulation in combat so no wave-clear happens
  g.waveState = 'cleared'; g.clearTimer = 999;
});
await page.waitForTimeout(1200);
// measure RAF cadence for 3 seconds while the player fires on and off and enemies attack
const measure = async (label) => {
  const r = await page.evaluate(() => new Promise((resolve) => {
    const g = window.__cinderfall.game;
    const arr = []; let last = performance.now();
    const tick = (now) => {
      arr.push(now - last); last = now;
      // keep player alive for measurement
      if (g.player.health < 40) g.player.health = 100;
      if (arr.length >= 120) resolve(arr); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  const avg = r.reduce((a, b) => a + b, 0) / r.length;
  const sorted = [...r].sort((a, b) => a - b);
  const st = await page.evaluate(() => { const s = window.__cinderfall.state(); return { fpsAvg: +s.fps.toFixed(1), dpr: +s.dpr.toFixed(3), step: s.adaptiveStep, preset: s.preset, alive: s.alive, hp: +s.health.toFixed(0) }; });
  console.log(label, JSON.stringify({ rafFps: +(1000 / avg).toFixed(1), medMs: +sorted[60].toFixed(1), p95Ms: +sorted[114].toFixed(1), ...st }));
};
await measure('idle-no-fire');
await page.evaluate(() => { window.__cinderfall.game.input.firing = true; });
await measure('firing');
await page.evaluate(() => { window.__cinderfall.game.input.firing = false; });
await page.screenshot({ path: '.shots/perf-play.jpg', type: 'jpeg', quality: 80 });
console.log('FINAL', JSON.stringify(await page.evaluate(() => { const s = window.__cinderfall.state(); return { fps: +s.fps.toFixed(1), dpr: +s.dpr.toFixed(3), step: s.adaptiveStep, preset: s.preset, alive: s.alive, quality: s.quality }; })));
await browser.close();

