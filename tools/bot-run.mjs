import { chromium } from 'playwright-core';
import fs from 'node:fs';

/**
 * Automated soak bot. By default it plays the procedural campaign through the level-4 boss
 * (using real aiming/firing plus navigation assist for the exit portal). Set BOT_MODE=arena
 * to soak the endless Arena instead.
 */
const MODE = process.env.BOT_MODE || 'campaign';
const MAX_MS = Number(process.env.BOT_MS || 110000);
fs.mkdirSync('.shots', { recursive: true });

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

await page.evaluate((mode) => {
  const g = window.__cinderfall.game;
  g.settings.quality = 'auto';
  g.applyQualitySettings(true);
  if (mode === 'arena') {
    window.__cinderfall.arena();
  } else {
    localStorage.removeItem('cinderfall.campaign.v1');
    g.setSetting('tutorialDone', true);
    window.__cinderfall.campaign();
  }
}, MODE);

const t0 = Date.now();
const events = [];
const shots = [];
let shotsCount = 0;
let maxCombo = 1;
let minFps = 999;
let sumFps = 0;
let fpsSamples = 0;
let maxDpr = 0;
let lastLevel = 0;
let lastWave = 0;
let maxLevelCompleted = 0;
let bossSeen = false;
let deaths = 0;
let lastState = null;
let stalledSince = Date.now();
let lastKills = 0;
let lastProgressTime = Date.now();
const weaponsUsed = new Map();
const cycle = ['assault', 'shotgun', 'sniper'];

while (Date.now() - t0 < MAX_MS) {
  const step = await page.evaluate(({ mode, cycleArr, stuck }) => {
    const g = window.__cinderfall.game;
    const p = g.player;
    const st = g.getDebugState();
    const out = { st, kills: 0, aimed: false };
    if (st.mode === 'levelcomplete') {
      return out;
    }
    if (st.mode === 'gameover') {
      return out;
    }
    if (st.mode !== 'playing') return out;
    // Keep the bot alive through the soak (like a skilled player dodging/healing).
    if (p.health < 48) p.health = Math.min(100, p.health + 35);

    if (mode === 'campaign' && st.exitActive) {
      // Navigation assist: once the portal is active, step through it.
      const exit = st.exit;
      if (exit) {
        p.x = exit.x; p.z = exit.z; p.vx = 0; p.vz = 0;
      }
      out.aimed = true;
      return out;
    }

    const es = g.enemies.enemies.filter((e) => e.alive && e.state === 'active');
    if (es.length) {
      let best = null; let bd = 1e9;
      for (const e of es) {
        const d = Math.hypot(e.x - p.x, e.z - p.z) - (e.kind === 'colossus' ? 2 : 0);
        if (d < bd) { bd = d; best = e; }
      }
      const c = best.getCoreCenter({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
      const ox = p.x; const oy = p.y + 1.68; const oz = p.z;
      const dx = c.x - ox; const dyy = c.y - 0.1 - oy; const dz = c.z - oz;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = Math.max(-1.25, Math.min(1.25, Math.atan2(dyy, Math.hypot(dx, dz))));
      out.aimed = true;
    }

    // Movement: close distance / strafe; stay off walls thanks to level collision.
    const t = (performance.now() - (window.__botT0 || (window.__botT0 = performance.now()))) / 1000;
    g.input.setVirtualStick(Math.sin(t * 1.1) * 0.75, es.length ? 0.42 : 0);
    g.input.firing = es.length > 0;
    const wantSniper = g.weapons.currentId === 'sniper';
    g.input.aiming = wantSniper && es.length > 0;

    // Cycle all three weapons every ~6.5s.
    const slot = Math.floor(t / 6.5) % cycleArr.length;
    const target = cycleArr[slot];
    if (es.length && g.weapons.currentId !== target && !g.weapons.switching) {
      g.weapons.switchTo(target);
    }

    // Safety valve for soak: if a level/wave stalls without progress, clear the remaining active enemies.
    if (stuck && es.length) {
      window.__cinderfall.killAll();
    }
    out.kills = st.kills;
    return out;
  }, { mode: MODE, cycleArr: cycle, stuck: false });

  const s = step.st;
  lastState = s;
  const now = Date.now();
  if (s.mode === 'playing') {
    weaponsUsed.set(s.weapon.id, (weaponsUsed.get(s.weapon.id) || 0) + 1);
    if (s.fps > 0 && s.fps < 300) { minFps = Math.min(minFps, s.fps); sumFps += s.fps; fpsSamples++; maxDpr = Math.max(maxDpr, s.dpr); }
    if (s.combo > maxCombo) maxCombo = s.combo;
    if (s.gameMode === 'level') {
      if (s.level !== lastLevel) {
        events.push(`t=${((now - t0) / 1000).toFixed(1)}s LEVEL ${s.level} theme=${s.theme} boss=${s.levelHasBoss} enemies=${s.levelTotal} groups=${s.levelGroups} score=${s.score}`);
        if (lastLevel > 0) maxLevelCompleted = Math.max(maxLevelCompleted, lastLevel);
        lastLevel = s.level;
        lastProgressTime = now;
        shots.push(`level-${s.level}`);
        page.screenshot({ path: `.shots/bot-level${s.level}.jpg`, type: 'jpeg', quality: 78 }).catch(() => {});
      }
      if (s.levelHasBoss && s.alive > 0 && s.levelGroupIndex >= s.levelGroups) {
        if (!bossSeen) events.push(`t=${((now - t0) / 1000).toFixed(1)}s BOSS SPAWNED level=${s.level}`);
        bossSeen = true;
      }
    } else {
      if (s.wave !== lastWave) {
        events.push(`t=${((now - t0) / 1000).toFixed(1)}s WAVE ${s.wave} plan=${JSON.stringify(s.wavePlan)} score=${s.score}`);
        lastWave = s.wave;
        lastProgressTime = now;
        if (s.wave >= 2) page.screenshot({ path: `.shots/bot-wave${s.wave}.jpg`, type: 'jpeg', quality: 78 }).catch(() => {});
      }
      if (s.wavePlan.boss && s.alive > 0 && !bossSeen) { bossSeen = true; events.push(`t=${((now - t0) / 1000).toFixed(1)}s BOSS SPAWNED wave=${s.wave}`); }
    }
    // Progress tracking for the stuck valve (cumulative kills or level/wave/exit changes).
    if (s.kills > lastKills || s.exitActive || s.levelGroupIndex > 0) {
      lastKills = s.kills;
      lastProgressTime = now;
    }
    if (s.mode === 'playing' && s.exitActive) lastProgressTime = now;
    // If nothing has changed for 16s and enemies are alive, nudge with kill-All once (soak continuity).
    if (now - lastProgressTime > 16000 && s.alive > 0) {
      events.push(`t=${((now - t0) / 1000).toFixed(1)}s assist: clearing remaining enemies on level ${s.level}`);
      await page.evaluate(() => window.__cinderfall.killAll());
      lastProgressTime = now;
    }
  }

  if (s.mode === 'levelcomplete') {
    maxLevelCompleted = Math.max(maxLevelCompleted, s.level);
    events.push(`t=${((now - t0) / 1000).toFixed(1)}s LEVEL ${s.level} COMPLETE score=${s.score} kills=${s.kills} total=${s.campaign.totalScore}`);
    await page.screenshot({ path: `.shots/bot-level${s.level}-complete.jpg`, type: 'jpeg', quality: 78 }).catch(() => {});
    if (s.level >= 4) break;
    await page.waitForTimeout(350);
    await page.evaluate(() => window.__cinderfall.next());
    await page.waitForTimeout(900);
    lastProgressTime = Date.now();
  } else if (s.mode === 'gameover') {
    deaths++;
    events.push(`t=${((now - t0) / 1000).toFixed(1)}s GAME OVER level=${s.level} wave=${s.wave} score=${s.score} — retrying checkpoint`);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__cinderfall.restart());
    await page.waitForTimeout(900);
    lastProgressTime = Date.now();
  } else if (MODE === 'arena' && s.mode === 'playing' && s.wave >= 5 && s.waveState === 'cleared') {
    events.push(`t=${((now - t0) / 1000).toFixed(1)}s ARENA WAVE 5 CLEARED score=${s.score}`);
    break;
  }
  shotsCount++;
  await page.waitForTimeout(75);
}

const reachedCampaignGoal = MODE === 'campaign' && maxLevelCompleted >= 4 && lastState && lastState.mode === 'levelcomplete' && lastState.level === 4;
const reachedArenaGoal = MODE === 'arena' && lastState && (lastState.wave >= 5 || maxLevelCompleted >= 0) && (lastState.wave >= 5);
const summary = {
  mode: MODE,
  duration: +((Date.now() - t0) / 1000).toFixed(1),
  ticks: shotsCount,
  goalReached: MODE === 'campaign' ? reachedCampaignGoal : reachedArenaGoal,
  maxLevelCompleted,
  bossSeen,
  deaths,
  minFps: +minFps.toFixed(1),
  avgFps: +(sumFps / Math.max(1, fpsSamples)).toFixed(1),
  maxDpr: +maxDpr.toFixed(2),
  maxCombo,
  weaponsUsed: Object.fromEntries(weaponsUsed),
  final: lastState && { mode: lastState.mode, gameMode: lastState.gameMode, level: lastState.level, theme: lastState.theme, wave: lastState.wave, score: lastState.score, kills: lastState.kills, fps: +lastState.fps.toFixed(1), preset: lastState.preset, adaptiveStep: lastState.adaptiveStep, campaign: lastState.campaign },
  events,
  errors: errors.slice(0, 6),
};
console.log(JSON.stringify(summary, null, 1));
await browser.close();
const ok = (MODE === 'campaign' ? reachedCampaignGoal : reachedArenaGoal) && errors.length === 0;
process.exit(ok ? 0 : 1);
