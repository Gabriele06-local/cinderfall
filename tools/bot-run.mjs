import { chromium } from 'playwright-core';
const MAX_MS = Number(process.env.BOT_MS || 85000);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__cinderfall);
await page.waitForTimeout(900);
await page.evaluate(() => {
  const g = window.__cinderfall.game;
  g.settings.quality = 'auto';
  g.applyQualitySettings(true);
  window.__cinderfall.start();
});
const t0 = Date.now();
const events = [];
let lastWave = 0;
let lastState = null;
let shots = 0;
let maxCombo = 1;
let minFps = 999;
let maxDpr = 0;
let sumFps = 0; let fpsSamples = 0;
let sawBoss = false;
let bossShot = false;
const seenKinds = new Set();
while (Date.now() - t0 < MAX_MS) {
  const step = await page.evaluate(() => {
    const g = window.__cinderfall.game;
    const p = g.player;
    const es = g.enemies.enemies.filter((e) => e.active);
    let dy = null;
    if (es.length) {
      // target the closest enemy, aiming at its body center or core
      let best = null; let bd = 1e9;
      for (const e of es) {
        const d = Math.hypot(e.x - p.x, e.z - p.z) - (e.kind === 'colossus' ? 2 : 0);
        if (d < bd) { bd = d; best = e; }
      }
      const c = best.getBodyCenter({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
      // aim slightly toward the core height (crits count) with fallback body center
      const core = best.getCoreCenter({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
      const tx = core.x, ty = core.y - 0.15, tz = core.z;
      const ox = p.x, oy = p.y + 1.68, oz = p.z;
      const dx = tx - ox, dyy = ty - oy, dz = tz - oz;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = Math.atan2(dyy, Math.hypot(dx, dz));
      dy = bd;
    }
    // strafe gently + periodic dash; use input virtual stick so movement code is exercised
    const t = (performance.now() - (window.__botT0 || (window.__botT0 = performance.now()))) / 1000;
    g.input.setVirtualStick(Math.sin(t * 0.9) * 0.85, dy !== null && dy < 7 ? -0.5 : 0.55);
    if (dy !== null && dy < 3.6 && p.dashCooldown <= 0) p.tryDash(Math.sin(t * 0.9) * 0.9, dy !== null && dy < 5 ? -0.4 : 0.6);
    g.input.firing = es.length > 0;
    // weapon cycling every ~6 seconds to exercise both guns
    if (es.length && Math.floor(t / 5) % 2 === 1 && g.weapons.currentId === 'pulse' && !g.weapons.switching) g.weapons.switchTo('scatter');
    if (es.length && Math.floor(t / 5) % 2 === 0 && g.weapons.currentId === 'scatter' && !g.weapons.switching) g.weapons.switchTo('pulse');
    if (p.health < 55) p.health = Math.min(100, p.health + 20);
    const st = g.getDebugState();
    return { st, kinds: es.map((e) => e.kind + (e.boss ? '*' : '')), dy, time: t };
  });
  const s = step.st;
  lastState = s;
  for (const k of step.kinds) seenKinds.add(k);
  if (s.wave !== lastWave) {
    events.push(`t=${((Date.now() - t0) / 1000).toFixed(1)}s wave=${s.wave} plan=${JSON.stringify(s.wavePlan)} score=${s.score} hp=${Math.round(s.health)} fps=${s.fps.toFixed(1)} dpr=${s.dpr.toFixed(2)} step=${s.adaptiveStep}`);
    lastWave = s.wave;
    if (s.wave >= 2) await page.screenshot({ path: `.shots/bot-wave${s.wave}.jpg`, type: 'jpeg', quality: 78 }).catch(() => {});
  }
  if (s.wavePlan.boss && step.kinds.some((k) => k.endsWith('*')) && !bossShot) {
    bossShot = true; sawBoss = true;
    events.push(`t=${((Date.now() - t0) / 1000).toFixed(1)}s BOSS ON FIELD wave=${s.wave}`);
    await page.screenshot({ path: `.shots/bot-boss.jpg`, type: 'jpeg', quality: 78 }).catch(() => {});
  }
  if (s.wave >= 5 && s.waveState === 'cleared') {
    events.push(`BOSS WAVE CLEARED score=${s.score}`);
    break;
  }
  if (s.mode === 'dying' || s.mode === 'gameover') {
    events.push(`DIED at wave ${s.wave}, kills=${s.kills}`);
    break;
  }
  if (s.mode === 'playing' && s.fps > 0 && s.fps < 300) { minFps = Math.min(minFps, s.fps); sumFps += s.fps; fpsSamples++; maxDpr = Math.max(maxDpr, s.dpr); }
  if (s.combo > maxCombo) maxCombo = s.combo;
  shots++;
  await page.waitForTimeout(70);
}
const summary = { duration: ((Date.now() - t0) / 1000).toFixed(1), shots, sawBoss, minFps: +minFps.toFixed(1), avgFps: +(sumFps / Math.max(1, fpsSamples)).toFixed(1), maxCombo, seenKinds: [...seenKinds], final: lastState, events, errors: errors.slice(0, 5) };
console.log(JSON.stringify(summary, null, 1));
await browser.close();

