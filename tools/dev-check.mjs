import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('.shots');
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.GAME_URL || 'http://127.0.0.1:5173/?debug=1';
const mode = process.argv[2] || 'desktop';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--enable-zero-copy',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-features=CalculateNativeWinOcclusion',
  ],
});

const isMobile = mode === 'mobile';
const ctx = await browser.newContext({
  viewport: isMobile ? { width: 915, height: 412 } : { width: 1600, height: 900 },
  deviceScaleFactor: isMobile ? 2 : 1,
  hasTouch: isMobile,
  isMobile: isMobile,
});
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const url = URL + (isMobile ? '&touch=1' : '');
await page.goto(url, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction(() => !!window.__cinderfall, null, { timeout: 30000 });
await page.waitForTimeout(1600);

const info = async () => page.evaluate(() => {
  const g = window.__cinderfall.game;
  const gl = g.renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    state: window.__cinderfall.state(),
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'n/a',
  };
});
console.log('BOOT', JSON.stringify(await info(), null, 1));
await page.screenshot({ path: path.join(OUT, `${mode}-menu.jpg`), type: 'jpeg', quality: 82 });

if (mode !== 'menu') {
  // Procedural campaign level snapshot (skip the first-run tutorial for deterministic shots).
  await page.evaluate(() => { const g = window.__cinderfall.game; g.setSetting('tutorialDone', true); window.__cinderfall.campaign(); });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, `${mode}-campaign.jpg`), type: 'jpeg', quality: 82 });
  console.log('CAMPAIGN', JSON.stringify((await info()).state, null, 1));

  // Classic Arena with one of each enemy for model/combat inspection.
  await page.evaluate(() => window.__cinderfall.arena());
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, `${mode}-play-idle.jpg`), type: 'jpeg', quality: 82 });
  await page.evaluate(() => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.spawnQueue = []; g.spawnIndex = 0; g.waveState = 'cleared'; g.clearTimer = 999;
    window.__cinderfall.look(0, -0.04);
    window.__cinderfall.spawn('stalker', -2.4, -7.2);
    window.__cinderfall.spawn('stalker', -3.8, -9.5);
    window.__cinderfall.spawn('warden', 0.6, -11.5);
    window.__cinderfall.spawn('colossus', 4.0, -9.5);
  });
  await page.waitForTimeout(1050);
  await page.screenshot({ path: path.join(OUT, `${mode}-enemies.jpg`), type: 'jpeg', quality: 82 });
  console.log('ARENA', JSON.stringify((await info()).state, null, 1));
}

console.log('LOGS\n' + logs.slice(-30).join('\n'));
await browser.close();
