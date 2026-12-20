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
const launch = () => chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const browser = await launch();

const overlap = (a, b) => !!a && !!b && a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5;
const CONTROLS = ['btn-touch-fire', 'btn-touch-aim', 'btn-touch-dash', 'btn-touch-switch', 'btn-touch-jump', 'btn-touch-reload', 'stick-zone'];
const HUD_BLOCKS = ['hud-weapon', 'hud-health', '.hud-actions', '.hud-wave', '.hud-score', 'hud-objective', 'kill-feed'];

async function auditLayout(page) {
  return page.evaluate(({ controls, hudBlocks }) => {
    const rs = {};
    const read = (sel) => {
      const el = sel.startsWith('.') ? document.querySelector(sel) : document.getElementById(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vis: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 };
    };
    for (const id of [...controls, ...hudBlocks, 'btn-hud-fullscreen', 'btn-hud-pause', 'btn-hud-audio']) rs[id] = read(id);
    return { vw: innerWidth, vh: innerHeight, rs };
  }, { controls: CONTROLS, hudBlocks: HUD_BLOCKS });
}
function layoutProblems(info) {
  const R = info.rs;
  const outOfView = [];
  for (const [k, r] of Object.entries(R)) {
    if (!r || !r.vis) continue;
    if (r.x < -1 || r.y < -1 || r.r > info.vw + 1 || r.b > info.vh + 1) outOfView.push(k);
  }
  const overlaps = [];
  const visibleControls = CONTROLS.filter((c) => R[c] && R[c].vis);
  for (let i = 0; i < visibleControls.length; i++) for (let j = i + 1; j < visibleControls.length; j++) {
    if (overlap(R[visibleControls[i]], R[visibleControls[j]])) overlaps.push(`${visibleControls[i]} x ${visibleControls[j]}`);
  }
  const hudOverlaps = [];
  for (const c of visibleControls) {
    for (const h of HUD_BLOCKS) {
      if (h === 'kill-feed' || h === 'hud-objective') continue;
      if (overlap(R[c], R[h])) hudOverlaps.push(`${c} x ${h}`);
    }
  }
  const topOverlaps = [];
  if (overlap(R['.hud-wave'], R['.hud-score'])) topOverlaps.push('wave x score');
  if (overlap(R['.hud-score'], R['.hud-actions'])) topOverlaps.push('score x actions');
  if (overlap(R['btn-hud-fullscreen'], R['btn-hud-audio']) || overlap(R['btn-hud-audio'], R['btn-hud-pause'])) topOverlaps.push('actions');
  return { outOfView, overlaps, hudOverlaps, topOverlaps };
}

// ============================================================ MAIN MOBILE CONTEXT 915x412
{
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2.5, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  const state = () => page.evaluate(() => window.__cinderfall.state());
  const rect = (sel) => page.evaluate((s) => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
  const inside = (r, v) => !!r && r.x >= -1 && r.y >= -1 && r.r <= v.w + 1 && r.b <= v.h + 1;
  const setRange = (id, v) => page.evaluate(({ id, v }) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, { id, v });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 6, radiusY: 6, force: 1 })) });
  const center = async (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, sel);
  // Real touch tap through the same CDP touch pipeline used for multi-touch gestures.
  const tapSel = async (sel, id = 90) => { const c = await center(sel); await touch('touchStart', [{ x: c.x, y: c.y, id }]); await sleep(45); await touch('touchEnd', []); await sleep(140); };

  await page.goto('http://127.0.0.1:5173/?touch=1&debug=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await sleep(1400);
  let vp = { w: 915, h: 412 };
  let s = await state();
  check('touch mode detected with compact mobile preset', s.isTouch === true && await page.evaluate(() => document.body.classList.contains('is-touch')) && s.preset === 'medium' && s.dpr <= 1.2, `preset=${s.preset} dpr=${s.dpr.toFixed(2)}`);
  check('desktop key hints hidden on touch', !(await page.isVisible('#menu-quickhints')) && !(await page.isVisible('#play-key-hint')));
  const footerRects = {};
  for (const id of ['btn-controls', 'btn-settings', 'btn-tutorial', 'btn-fullscreen']) footerRects[id] = await rect(`#${id}`);
  const playR = await rect('#btn-play');
  const arenaR = await rect('#btn-arena');
  check('mobile menu CTA + footer chips fit in landscape viewport', inside(playR, vp) && inside(arenaR, vp) && Object.values(footerRects).every((r) => inside(r, vp)), JSON.stringify({ playR, settings: footerRects['btn-settings'] }));
  const vpMeta = await page.getAttribute('meta[name="viewport"]', 'content');
  check('viewport meta keeps accessibility zoom outside gameplay', !/user-scalable\s*=\s*no/i.test(vpMeta || '') && !/maximum-scale\s*=\s*1(\.0)?\b/i.test(vpMeta || ''), vpMeta);
  check('menu pinch/double-tap gestures stay native', await page.evaluate(() => {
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

  // controls manual
  await page.tap('#btn-controls'); await sleep(250);
  const cpR = await rect('#controls-panel');
  const cpText = await page.textContent('#controls-panel');
  check('touch controls manual opens with 7 controls + HUD editor tip', (await page.isVisible('#controls-panel')) && inside(cpR, vp) && /Sniper/i.test(cpText) && /MIRA/.test(cpText) && /SALTO/.test(cpText) && /RICARICA/.test(cpText) && /HUD SU MISURA/.test(cpText));
  await page.tap('#btn-controls-close'); await sleep(200);

  // settings modal on touch
  await page.tap('#btn-settings'); await sleep(400);
  const settingsR = await rect('#settings-panel');
  check('settings modal fits mobile landscape and scrolls internally', (await page.isVisible('#screen-settings')) && inside(settingsR, vp) && await page.evaluate(() => { const b = document.getElementById('settings-body'); return b.scrollHeight > b.clientHeight && getComputedStyle(b).overflowY === 'auto'; }), JSON.stringify(settingsR));
  await page.screenshot({ path: `${OUT}/mobile-02-settings.jpg`, type: 'jpeg', quality: 82 });
  await setRange('set-sens-x', 1.6);
  await setRange('set-sens-y', 0.7);
  await page.tap('#set-inverty');
  await sleep(160);
  s = await state();
  check('per-axis sensitivity + invert Y adjustable on touch', s.settings.sensitivityX === 1.6 && s.settings.sensitivityY === 0.7 && s.settings.invertY === true);
  await page.tap('#set-inverty');
  await setRange('set-sens-x', 1); await setRange('set-sens-y', 1);
  // crosshair options (tap auto-scrolls inside settings body)
  await page.tap('#crosshair-shapes [data-shape="circle"]');
  await page.tap('#crosshair-colors [data-color="#62ffc6"]');
  await setRange('set-ch-size', 1.15);
  await sleep(160);
  const chCss = await page.evaluate(() => { const c = document.getElementById('hud-crosshair'); const cs = getComputedStyle(c); return { cls: c.className, color: cs.getPropertyValue('--ch-color').trim(), size: cs.getPropertyValue('--ch-size').trim() }; });
  check('crosshair shape/color/size customization works on touch', /shape-circle/.test(chCss.cls) && chCss.color === '#62ffc6' && chCss.size === '1.15', JSON.stringify(chCss));
  // quality low/auto
  await page.tap('#quality-options [data-quality="low"]'); await sleep(300);
  s = await state();
  const lowOk = s.quality === 'low' && s.preset === 'low';
  await page.tap('#quality-options [data-quality="auto"]'); await sleep(300);
  s = await state();
  check('quality options LOW and AUTO switch presets on mobile', lowOk && s.quality === 'auto' && s.preset === 'medium', `preset=${s.preset}`);

  // layout editor via settings (touch drag + presets + autosave)
  await page.tap('#btn-open-layout'); await sleep(500);
  check('HUD layout editor opens on touch with 7 controls and editor toolbar', await page.evaluate(() => !document.getElementById('layout-editor').hidden && document.body.classList.contains('is-layout-editing') && document.querySelectorAll('#layout-items .layout-chip').length === 7));
  await page.screenshot({ path: `${OUT}/mobile-03-layout.jpg`, type: 'jpeg', quality: 82 });
  const fire0 = await center('#btn-touch-fire');
  await touch('touchStart', [{ x: fire0.x, y: fire0.y, id: 1 }]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: fire0.x - i * 46, y: fire0.y - i * 17, id: 1 }]); await sleep(28); }
  await touch('touchEnd', []);
  await sleep(260);
  s = await state();
  check('touch drag moves FUOCO and switches preset to Custom', s.layout.preset === 'custom' && s.layout.items.fire.x < 0.68 && s.layout.items.fire.y < 0.62, JSON.stringify(s.layout.items.fire));
  await tapSel('#layout-items [data-control="aim"]');
  await sleep(150);
  check('layout item selector switches the edited control to MIRA', await page.evaluate(() => document.querySelector('#layout-items .is-active')?.getAttribute('data-control')) === 'aim');
  await setRange('layout-size', 1.15); await sleep(120);
  await setRange('layout-opacity', 0.9); await sleep(160);
  await tapSel('#layout-items [data-control="switch"]');
  await tapSel('#layout-hide');
  await sleep(180);
  s = await state();
  check('per-control size/opacity/hide are independent (MIRA vs ARMA)', s.layout.items.aim.scale === 1.15 && s.layout.items.aim.opacity === 0.9 && s.layout.items.switch.hidden === true && s.layout.items.fire.scale === 1, JSON.stringify({ aim: s.layout.items.aim, sw: s.layout.items.switch.hidden }));
  await tapSel('#layout-presets [data-preset="claw"]'); await sleep(120);
  s = await state();
  check('Claw preset applies on touch', s.layout.preset === 'claw' && s.layout.items.fire.y < 0.4 && s.layout.items.aim.y < 0.3 && !s.layout.items.switch.hidden);
  await tapSel('#layout-presets [data-preset="minimal"]'); await sleep(120);
  s = await state();
  check('Minimal preset hides secondary buttons on touch', s.layout.preset === 'minimal' && s.layout.items.aim.hidden && s.layout.items.switch.hidden && s.layout.items.jump.hidden && s.layout.items.reload.hidden && !s.layout.items.fire.hidden);
  await tapSel('#btn-layout-reset'); await sleep(150);
  s = await state();
  check('Reset restores Default layout', s.layout.preset === 'default' && s.layout.items.fire.x === 0.9 && s.layout.items.switch.hidden === false);
  // final custom layout persisted for gameplay
  const fireR0 = await center('#btn-touch-fire');
  await touch('touchStart', [{ x: fireR0.x, y: fireR0.y, id: 2 }]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: fireR0.x - i * 50, y: fireR0.y - i * 17, id: 2 }]); await sleep(28); }
  await touch('touchEnd', []);
  await sleep(240);
  await tapSel('#layout-items [data-control="aim"]');
  await sleep(120);
  await setRange('layout-size', 1.15); await sleep(120);
  await setRange('layout-opacity', 0.9); await sleep(200);
  s = await state();
  const savedLayout = s.layout;
  check('layout autosaves to localStorage as Custom', savedLayout.preset === 'custom' && savedLayout.items.aim.scale === 1.15 && await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('cinderfall.layout.v1') || 'null'); return !!l && l.preset === 'custom' && l.items.aim.scale === 1.15; }));
  await tapSel('#btn-layout-done'); await sleep(200);
  check('closing editor returns to settings', await page.evaluate(() => document.getElementById('layout-editor').hidden && !document.getElementById('screen-settings').hidden));
  await page.tap('#btn-settings-close'); await sleep(250);

  // ============================================================ touch tutorial with real gestures
  await page.tap('#btn-play'); await sleep(1200);
  s = await state();
  check('first touch Play starts the interactive tutorial', s.mode === 'playing' && s.tutorial.active && s.tutorial.id === 'move' && /1\/7/.test(await page.textContent('#tutorial-eyebrow')), JSON.stringify(s.tutorial));
  check('tutorial ring highlights the joystick on touch', await page.evaluate(() => { const ring = document.getElementById('tutorial-ring'); const st = document.getElementById('stick-zone').getBoundingClientRect(); const r = ring.getBoundingClientRect(); return ring.classList.contains('is-visible') && Math.abs((r.left + r.right) / 2 - (st.left + st.right) / 2) < 6; }));
  await page.screenshot({ path: `${OUT}/mobile-04-tutorial.jpg`, type: 'jpeg', quality: 82 });
  // pause hides the tutorial card and resumes cleanly
  await page.tap('#btn-hud-pause'); await sleep(380);
  const tutPaused = await page.evaluate(() => ({ mode: window.__cinderfall.state().mode, vis: getComputedStyle(document.getElementById('tutorial-overlay')).visibility }));
  await page.tap('#btn-resume'); await sleep(420);
  check('pausing during tutorial hides the tutorial card, resume restores it', tutPaused.mode === 'paused' && tutPaused.vis === 'hidden' && await page.evaluate(() => getComputedStyle(document.getElementById('tutorial-overlay')).visibility === 'visible'));
  // step 1 move
  const stick = await center('#stick-zone');
  await touch('touchStart', [{ x: stick.x, y: stick.y, id: 1 }]);
  await touch('touchMove', [{ x: stick.x, y: stick.y - stick.h * 0.34, id: 1 }]);
  await sleep(620); await touch('touchEnd', []); await sleep(260);
  s = await state();
  check('tutorial: joystick movement advances to look', s.tutorial.id === 'look', JSON.stringify(s.tutorial));
  // step 2 look
  const lookC = { x: vp.w * 0.46, y: vp.h * 0.36 };
  await touch('touchStart', [{ x: lookC.x, y: lookC.y, id: 2 }]);
  for (let i = 1; i <= 4; i++) { await touch('touchMove', [{ x: lookC.x + i * 18, y: lookC.y, id: 2 }]); await sleep(28); }
  await touch('touchEnd', []); await sleep(280);
  s = await state();
  check('tutorial: drag-look advances to fire', s.tutorial.id === 'fire');
  // step 3 fire target
  const fireC = await center('#btn-touch-fire');
  await touch('touchStart', [{ x: fireC.x, y: fireC.y, id: 3 }]);
  for (let i = 0; i < 16; i++) { await sleep(150); s = await state(); if (s.tutorial.id !== 'fire') break; }
  await touch('touchEnd', []); await sleep(280);
  s = await state();
  check('tutorial: holding FUOCO kills the practice target', s.tutorial.id === 'switch' && s.kills >= 1, `kills=${s.kills}`);
  // step 4 switch
  const swC = await center('#btn-touch-switch');
  await touch('touchStart', [{ x: swC.x, y: swC.y, id: 4 }]); await sleep(50); await touch('touchEnd', []); await sleep(500);
  s = await state();
  check('tutorial: ARMA advances to aim', s.tutorial.id === 'aim' && s.weapon.id === 'shotgun', `weapon=${s.weapon.id}`);
  // step 5 aim
  const aimC = await center('#btn-touch-aim');
  await touch('touchStart', [{ x: aimC.x, y: aimC.y, id: 5 }]); await sleep(430); await touch('touchEnd', []); await sleep(260);
  s = await state();
  check('tutorial: holding MIRA advances to reload', s.tutorial.id === 'reload');
  // step 6 reload
  const rlC = await center('#btn-touch-reload');
  await touch('touchStart', [{ x: rlC.x, y: rlC.y, id: 6 }]); await sleep(50); await touch('touchEnd', []); await sleep(260);
  s = await state();
  check('tutorial: RICARICA advances to dash', s.tutorial.id === 'dash');
  // step 7 dash
  const dashC = await center('#btn-touch-dash');
  await touch('touchStart', [{ x: dashC.x, y: dashC.y, id: 7 }]); await sleep(50); await touch('touchEnd', []);
  await sleep(320);
  s = await state();
  check('tutorial completion enters campaign level 1 and saves tutorialDone', s.mode === 'playing' && s.gameMode === 'level' && s.level === 1 && s.tutorial.active === false && s.settings.tutorialDone === true && (await page.evaluate(() => JSON.parse(localStorage.getItem('cinderfall.settings.v2')).tutorialDone)) === true, JSON.stringify({ mode: s.mode, level: s.level }));
  check('tutorial overlay closed and transition veil played on level start', await page.evaluate(() => document.getElementById('tutorial-overlay').hidden && document.getElementById('transition-veil').classList.contains('is-active')));
  await sleep(900);

  // ============================================================ campaign HUD layout audit
  s = await state();
  check('campaign level 1 running with custom layout persisted', s.level === 1 && s.theme === 'ember' && s.layout.preset === 'custom' && Math.abs(s.layout.items.fire.x - savedLayout.items.fire.x) < 1e-6);
  const info1 = await auditLayout(page);
  const prob1 = layoutProblems(info1);
  check('all 7 touch controls + HUD blocks inside 915x412 viewport', prob1.outOfView.length === 0, JSON.stringify(prob1.outOfView));
  check('no overlaps between touch controls, HUD blocks or top clusters', prob1.overlaps.length === 0 && prob1.hudOverlaps.length === 0 && prob1.topOverlaps.length === 0, JSON.stringify(prob1));
  check('fullscreen button visible & inside top-right HUD during play', info1.rs['btn-hud-fullscreen'].vis && info1.rs['btn-hud-fullscreen'].r <= info1.vw);
  await page.screenshot({ path: `${OUT}/mobile-05-play.jpg`, type: 'jpeg', quality: 82 });

  // ============================================================ fullscreen controller
  const readFs = () => page.evaluate(() => { const g = window.__cinderfall.game; const btn = document.getElementById('btn-hud-fullscreen'); return { active: g.isFullscreenActive(), pseudo: g.fullscreenPseudo, native: !!document.fullscreenElement, body: document.body.className, pressed: btn.getAttribute('aria-pressed'), label: btn.getAttribute('aria-label') }; });
  const fs0 = await readFs();
  await page.tap('#btn-hud-fullscreen'); await sleep(700);
  const fs1 = await readFs();
  check('HUD fullscreen button toggles immersive mode', fs1.active !== fs0.active && fs1.pressed === String(fs1.active), JSON.stringify({ before: fs0.active, after: fs1.active, native: fs1.native, pseudo: fs1.pseudo }));
  check('fullscreen state reflected in body classes and aria label', fs1.active ? ((fs1.native && /is-fullscreen/.test(fs1.body)) || (fs1.pseudo && /is-pseudo-fullscreen/.test(fs1.body))) && /Esci/i.test(fs1.label) : !/is-(pseudo-)?fullscreen/.test(fs1.body) && /Attiva/i.test(fs1.label));
  const fsBtnR = await rect('#btn-hud-fullscreen');
  check('fullscreen button stays reachable inside viewport', inside(fsBtnR, await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))) && fsBtnR.w > 0, JSON.stringify(fsBtnR));
  await page.tap('#btn-hud-fullscreen'); await sleep(700);
  const fs2 = await readFs();
  check('HUD fullscreen button toggles back with matching aria state', fs2.active === fs0.active && fs2.pressed === String(fs2.active));
  await page.evaluate(() => { const g = window.__cinderfall.game; if (g.isFullscreenActive()) g.toggleFullscreen(); window.__origReqFS = Element.prototype.requestFullscreen; Element.prototype.requestFullscreen = () => Promise.reject(new Error('blocked')); });
  await sleep(500);
  await page.tap('#btn-hud-fullscreen'); await sleep(550);
  const fsP = await readFs();
  check('pseudo-fullscreen fallback engages when API is rejected', fsP.active === true && fsP.pseudo === true && /is-pseudo-fullscreen/.test(fsP.body) && fsP.pressed === 'true' && /Esci/i.test(fsP.label), JSON.stringify(fsP));
  await page.tap('#btn-hud-fullscreen'); await sleep(450);
  const fsP2 = await readFs();
  check('pseudo-fullscreen exits cleanly', fsP2.active === false && !/is-pseudo-fullscreen/.test(fsP2.body) && fsP2.pressed === 'false');
  await page.evaluate(() => { Element.prototype.requestFullscreen = window.__origReqFS; });
  await sleep(250);
  vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));

  // ============================================================ real multitouch input tests
  // Haptic stub
  await page.evaluate(() => { window.__vibes = []; try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p) => { window.__vibes.push(p); return true; } }); } catch { /* noop */ } });
  // freeze campaign spawns, reset player
  await page.evaluate(({ x, z, yaw }) => {
    const g = window.__cinderfall.game;
    g.enemies.clear(); g.levelGroupIndex = 0; g.levelGroupTimer = -1e9;
    g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100;
  }, { x: s.start.x, z: s.start.z, yaw: s.player.yaw });
  await sleep(150);
  const startPos = (await state()).player;
  // A) hold FUOCO + drag LOOK with second finger (CDP real touches)
  const fA = await center('#btn-touch-fire');
  const lA = { x: vp.w * 0.42, y: vp.h * 0.34 };
  const a0 = await state();
  await touch('touchStart', [{ x: fA.x, y: fA.y, id: 11 }]);
  await sleep(160);
  const fireOnly = await page.evaluate(() => ({ firing: window.__cinderfall.game.input.firing, pressed: document.getElementById('btn-touch-fire').classList.contains('is-pressed'), ammo: window.__cinderfall.state().weapon.ammo }));
  await touch('touchStart', [{ x: fA.x, y: fA.y, id: 11 }, { x: lA.x, y: lA.y, id: 12 }]);
  for (let i = 1; i <= 5; i++) {
    await touch('touchMove', [{ x: fA.x, y: fA.y, id: 11 }, { x: lA.x + i * 18, y: lA.y + i * 3, id: 12 }]);
    await sleep(32);
  }
  await sleep(360);
  const bothA = await page.evaluate(() => { const g = window.__cinderfall.game; const st = g.getDebugState(); return { firing: g.input.firing, pressed: document.getElementById('btn-touch-fire').classList.contains('is-pressed'), ammo: st.weapon.ammo, yaw: st.player.yaw, pitch: st.player.pitch }; });
  await touch('touchEnd', []);
  await sleep(220);
  const afterA = await page.evaluate(() => ({ firing: window.__cinderfall.game.input.firing, pressed: document.getElementById('btn-touch-fire').classList.contains('is-pressed') }));
  check('holding FUOCO keeps firing while a second finger drags the look area', fireOnly.firing && fireOnly.pressed && bothA.firing && bothA.pressed && bothA.ammo < fireOnly.ammo && bothA.ammo < a0.weapon.ammo && Math.abs(bothA.yaw - startPos.yaw) > 0.08 && Math.abs(bothA.pitch) > 0.005, JSON.stringify({ fireOnly, bothA, yaw0: startPos.yaw.toFixed(2) }));
  check('releasing all fingers stops fire and clears the pressed state', afterA.firing === false && afterA.pressed === false);
  check('haptic feedback fired while shooting on touch', await page.evaluate(() => Array.isArray(window.__vibes) && window.__vibes.length > 0), JSON.stringify(await page.evaluate(() => window.__vibes.slice(0, 6))));

  // B) individual finger release independence via synthetic TouchEvents
  const indep = await page.evaluate(async () => {
    const g = window.__cinderfall.game;
    const fire = document.getElementById('btn-touch-fire');
    const look = document.getElementById('look-zone');
    const mk = (type, target, id, x, y) => {
      const t = new Touch({ identifier: id, target, clientX: x, clientY: y });
      target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] }));
    };
    const end = (id, target, x, y) => {
      const t = new Touch({ identifier: id, target, clientX: x, clientY: y });
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
    };
    g.player.health = 100;
    mk('touchstart', fire, 41, 800, 300);
    mk('touchstart', look, 42, 400, 160);
    mk('touchmove', look, 42, 460, 166);
    await new Promise((r) => setTimeout(r, 160));
    const both = { firing: g.input.firing, yaw: g.player.yaw };
    end(42, look, 460, 166); // lift look finger only
    await new Promise((r) => setTimeout(r, 140));
    const afterLookLift = { firing: g.input.firing, pressed: fire.classList.contains('is-pressed') };
    end(41, fire, 800, 300); // lift fire finger
    await new Promise((r) => setTimeout(r, 80));
    const afterAll = { firing: g.input.firing, pressed: fire.classList.contains('is-pressed') };
    return { both, afterLookLift, afterAll };
  });
  check('lifting the look finger does not interrupt firing; lifting fire stops only fire', indep.both.firing === true && indep.afterLookLift.firing === true && indep.afterLookLift.pressed === true && indep.afterAll.firing === false && indep.afterAll.pressed === false, JSON.stringify(indep));

  // C) three fingers: joystick + look + fire simultaneously (real CDP touches)
  await page.evaluate(({ x, z, yaw }) => { const g = window.__cinderfall.game; g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100; }, { x: s.start.x, z: s.start.z, yaw: s.player.yaw });
  await sleep(120);
  const stC = await center('#stick-zone'); const fiC = await center('#btn-touch-fire');
  const tri0 = await state();
  const lC = { x: vp.w * 0.44, y: vp.h * 0.36 };
  await touch('touchStart', [{ x: stC.x, y: stC.y, id: 21 }]);
  await touch('touchMove', [{ x: stC.x, y: stC.y - stC.h * 0.34, id: 21 }]);
  await sleep(60);
  await touch('touchStart', [{ x: stC.x, y: stC.y - stC.h * 0.34, id: 21 }, { x: lC.x, y: lC.y, id: 22 }]);
  for (let i = 1; i <= 4; i++) { await touch('touchMove', [{ x: stC.x, y: stC.y - stC.h * 0.34, id: 21 }, { x: lC.x + i * 16, y: lC.y, id: 22 }]); await sleep(28); }
  await touch('touchStart', [{ x: stC.x, y: stC.y - stC.h * 0.34, id: 21 }, { x: lC.x + 64, y: lC.y, id: 22 }, { x: fiC.x, y: fiC.y, id: 23 }]);
  await sleep(560);
  const tri = await page.evaluate(() => { const g = window.__cinderfall.game; const st = g.getDebugState(); return { firing: g.input.firing, move: g.input.getMove(), ammo: st.weapon.ammo, yaw: st.player.yaw, x: st.player.x, z: st.player.z }; });
  await touch('touchEnd', []); await sleep(200);
  const triAfter = await page.evaluate(() => ({ firing: window.__cinderfall.game.input.firing, move: window.__cinderfall.game.input.getMove() }));
  const triMoved = Math.hypot(tri.x - tri0.player.x, tri.z - tri0.player.z);
  check('multi-touch: joystick + drag-look + hold-fire work at once', tri.firing === true && tri.move.z > 0.5 && tri.ammo < tri0.weapon.ammo && Math.abs(tri.yaw - tri0.player.yaw) > 0.05 && triMoved > 0.8, JSON.stringify({ firing: tri.firing, move: tri.move, ammo: `${tri0.weapon.ammo}->${tri.ammo}`, yawDelta: (tri.yaw - tri0.player.yaw).toFixed(2), moved: triMoved.toFixed(2) }));
  check('releasing all three fingers resets stick, look and fire', triAfter.firing === false && Math.abs(triAfter.move.x) < 0.01 && Math.abs(triAfter.move.z) < 0.01);

  // D) SALTO + RICARICA + ARMA + MIRA+FUOCO
  await page.evaluate(({ x, z, yaw }) => { const g = window.__cinderfall.game; g.player.x = x; g.player.z = z; g.player.vx = 0; g.player.vz = 0; g.player.yaw = yaw; g.player.pitch = 0; g.player.health = 100; g.enemies.clear(); }, { x: s.start.x, z: s.start.z, yaw: s.player.yaw });
  await sleep(100);
  const jC = await center('#btn-touch-jump');
  await touch('touchStart', [{ x: jC.x, y: jC.y, id: 31 }]); await sleep(50); await touch('touchEnd', []);
  await sleep(180);
  s = await state();
  check('SALTO touch button triggers a jump', s.player.y > 0.2, `y=${s.player.y.toFixed(2)}`);
  await sleep(700);
  // cycle weapons with ARMA: assault -> shotgun -> sniper
  const swC2 = await center('#btn-touch-switch');
  const tapBtn = async (sel, id) => { const c = await center(sel); await touch('touchStart', [{ x: c.x, y: c.y, id }]); await sleep(45); await touch('touchEnd', []); };
  await tapBtn('#btn-touch-switch', 32); await sleep(520);
  s = await state();
  const wShotgun = s.weapon.id === 'shotgun' && (await page.textContent('#touch-switch-label')).trim() === 'SNIPER';
  await tapBtn('#btn-touch-switch', 33); await sleep(520);
  s = await state();
  check('ARMA touch button cycles Assault -> Shotgun -> Sniper with labels', wShotgun && s.weapon.id === 'sniper' && (await page.textContent('#touch-switch-label')).trim() === 'ASSAULT', `weapon=${s.weapon.id}`);
  // MIRA + FUOCO with two fingers while scoped
  const aimC2 = await center('#btn-touch-aim'); const fireC2 = await center('#btn-touch-fire');
  const sniperAmmo0 = (await state()).weapon.ammo;
  await touch('touchStart', [{ x: aimC2.x, y: aimC2.y, id: 34 }]);
  await sleep(480);
  s = await state();
  check('holding MIRA scopes the sniper rifle on touch (~26° FOV)', s.scoped === true && s.fov < 30 && (await page.evaluate(() => document.body.classList.contains('is-scoped'))), `fov=${s.fov.toFixed(1)}`);
  await page.screenshot({ path: `${OUT}/mobile-06-scope.jpg`, type: 'jpeg', quality: 82 });
  await touch('touchStart', [{ x: aimC2.x, y: aimC2.y, id: 34 }, { x: fireC2.x, y: fireC2.y, id: 35 }]);
  await sleep(380);
  const scopeFire = await page.evaluate(() => { const g = window.__cinderfall.game; const st = g.getDebugState(); return { firing: g.input.firing, aiming: g.input.isAiming(), scoped: st.scoped, ammo: st.weapon.ammo }; });
  await touch('touchEnd', []); await sleep(320);
  const scopeAfter = await page.evaluate(() => { const g = window.__cinderfall.game; const st = g.getDebugState(); return { firing: g.input.firing, aiming: g.input.isAiming(), scoped: st.scoped }; });
  check('MIRA + FUOCO multi-touch fires while scoped and releases cleanly', scopeFire.firing && scopeFire.aiming && scopeFire.scoped && scopeFire.ammo < sniperAmmo0 && !scopeAfter.firing && !scopeAfter.aiming && !scopeAfter.scoped, JSON.stringify({ scopeFire, scopeAfter }));
  // RICARICA touch button reloads sniper
  await tapBtn('#btn-touch-reload', 36); await sleep(220);
  s = await state();
  const reloadStarted = s.weapon.reloading === true || s.weapon.ammo === 5;
  await sleep(1750);
  s = await state();
  check('RICARICA touch button reloads the weapon', reloadStarted && !s.weapon.reloading && s.weapon.ammo === 5, `ammo=${s.weapon.ammo}`);
  // SCATTO touch button
  const dp0 = (await state()).player;
  await tapBtn('#btn-touch-dash', 37); await sleep(260);
  const dsState = await state();
  check('SCATTO touch button triggers a dash', dsState.dash < 0.95 && Math.hypot(dsState.player.x - dp0.x, dsState.player.z - dp0.z) > 0.8, `moved=${Math.hypot(dsState.player.x - dp0.x, dsState.player.z - dp0.z).toFixed(2)}`);

  // E) touch zoom/scroll/selection guards + haptics off
  check('touch zoom/scroll/selection guards active during play', await page.evaluate(() => {
    const html = document.documentElement;
    const look = document.getElementById('look-zone');
    const t1 = new Touch({ identifier: 1, target: look, clientX: 420, clientY: 180 });
    const t2 = new Touch({ identifier: 2, target: look, clientX: 500, clientY: 180 });
    const pinch = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t1, t2] });
    look.dispatchEvent(pinch);
    const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    document.getElementById('game-canvas').dispatchEvent(dbl);
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
    window.dispatchEvent(wheel);
    const ctxMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.getElementById('game-canvas').dispatchEvent(ctxMenu);
    return html.classList.contains('is-playing') && getComputedStyle(html).touchAction === 'none' && getComputedStyle(look).touchAction === 'none' && pinch.defaultPrevented && dbl.defaultPrevented && wheel.defaultPrevented && ctxMenu.defaultPrevented;
  }));

  // ============================================================ pause + resume + zoom outside play
  await page.tap('#btn-hud-pause'); await sleep(380);
  s = await state();
  check('HUD pause button pauses on mobile', s.mode === 'paused' && await page.isVisible('#screen-pause'));
  const pauseRects = { resume: await rect('#btn-resume'), settings: await rect('#btn-settings-pause'), hud: await rect('#btn-layout-pause'), fs: await rect('#btn-fullscreen-pause') };
  check('pause panel fits mobile landscape with settings/HUD/fullscreen shortcuts', Object.values(pauseRects).every((r) => inside(r, vp)), JSON.stringify(pauseRects));
  check('pause releases playing flags and native gestures over pause overlay', await page.evaluate(() => {
    const panel = document.querySelector('#screen-pause .panel');
    const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    panel.dispatchEvent(dbl);
    const t1 = new Touch({ identifier: 1, target: panel, clientX: 420, clientY: 180 });
    const t2 = new Touch({ identifier: 2, target: panel, clientX: 500, clientY: 180 });
    const pinch = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t1, t2] });
    panel.dispatchEvent(pinch);
    return !document.documentElement.classList.contains('is-playing') && !dbl.defaultPrevented && !pinch.defaultPrevented;
  }));
  await page.screenshot({ path: `${OUT}/mobile-07-pause.jpg`, type: 'jpeg', quality: 82 });
  await page.tap('#btn-resume'); await sleep(500);
  s = await state();
  const resumedGuards = await page.evaluate(() => document.documentElement.classList.contains('is-playing') && getComputedStyle(document.documentElement).touchAction === 'none');
  check('resume restores play mode and zoom guards', s.mode === 'playing' && resumedGuards, `mode=${s.mode}`);

  // ============================================================ campaign clear -> level complete -> next level
  await page.evaluate(() => { const g = window.__cinderfall.game; g.enemies.clear(); g.levelGroupIndex = 0; g.levelGroupTimer = 0; g.player.health = 100; });
  for (let i = 0; i < 45; i++) {
    s = await state();
    if (s.exitActive || s.mode !== 'playing') break;
    await page.evaluate(() => { window.__cinderfall.killAll(); window.__cinderfall.game.player.health = 100; });
    await sleep(900);
  }
  s = await state();
  check('mobile campaign: clearing all groups activates exit portal', s.exitActive === true, `exitActive=${s.exitActive} groups=${s.levelGroupIndex}/${s.levelGroups}`);
  check('touch objective chip switches to portal with distance', /PORTALE/.test(await page.textContent('#hud-objective-text')) && /\d+\s?m/.test(await page.textContent('#hud-objective-dist')));
  const scoreBefore = s.score;
  await page.evaluate(() => { const st = window.__cinderfall.state(); window.__cinderfall.teleport(st.exit.x, st.exit.z); });
  await sleep(650);
  s = await state();
  const lcNextR = await rect('#btn-next-level'); const lcMenuR = await rect('#btn-menu-levelcomplete');
  check('mobile level complete screen appears with full stats', s.mode === 'levelcomplete' && (await page.isVisible('#screen-levelcomplete')) && /LIVELLO 01 COMPLETATO/.test(await page.textContent('#lc-title')) && /^\d+%$/.test((await page.textContent('#lc-acc')).trim()) && /^\d+:\d{2}$/.test((await page.textContent('#lc-time')).trim()), `${await page.textContent('#lc-acc')} | ${await page.textContent('#lc-time')}`);
  check('level complete screen + buttons fit mobile landscape', inside(lcNextR, vp) && inside(lcMenuR, vp), JSON.stringify(lcNextR));
  const cp1 = await page.evaluate(() => JSON.parse(localStorage.getItem('cinderfall.campaign.v1') || 'null'));
  check('mobile campaign autosaves level 2 checkpoint + score', cp1.currentLevel === 2 && cp1.unlockedLevel === 2 && cp1.levelSeed > 0 && cp1.totalScore === scoreBefore + 300, JSON.stringify({ level: cp1.currentLevel, total: cp1.totalScore }));
  await page.screenshot({ path: `${OUT}/mobile-08-levelcomplete.jpg`, type: 'jpeg', quality: 82 });
  await page.tap('#btn-next-level'); await sleep(1100);
  s = await state();
  check('tap LIVELLO SUCCESSIVO loads level 2 frost on mobile', s.mode === 'playing' && s.level === 2 && s.theme === 'frost' && await page.isVisible('#touch-controls') && s.score === cp1.totalScore, JSON.stringify({ mode: s.mode, level: s.level, theme: s.theme }));
  await page.screenshot({ path: `${OUT}/mobile-09-level2.jpg`, type: 'jpeg', quality: 82 });

  // ============================================================ portrait guard + restore
  await page.setViewportSize({ width: 412, height: 915 });
  await sleep(500);
  const rot = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('rotate-overlay')); return { display: cs.display, mode: window.__cinderfall.state().mode, playing: document.documentElement.classList.contains('is-playing') }; });
  check('portrait during gameplay shows rotate guard and pauses', rot.display === 'flex' && rot.mode === 'paused' && !rot.playing, JSON.stringify(rot));
  await page.setViewportSize({ width: 915, height: 412 });
  await sleep(500);
  const rot2 = await page.evaluate(() => ({ display: getComputedStyle(document.getElementById('rotate-overlay')).display, mode: window.__cinderfall.state().mode }));
  check('landscape hides rotate guard and keeps pause panel', rot2.display === 'none' && rot2.mode === 'paused', JSON.stringify(rot2));
  await page.tap('#btn-resume'); await sleep(500);
  s = await state();
  check('resume after rotation returns to level 2', s.mode === 'playing' && s.level === 2, `mode=${s.mode} level=${s.level}`);

  // ============================================================ offline + suspension + game over + retry
  await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await sleep(160);
  const off = await page.evaluate(() => ({ online: window.__cinderfall.state().online, banner: !document.getElementById('net-banner').hidden }));
  await page.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(160);
  const on = await page.evaluate(() => ({ online: window.__cinderfall.state().online, banner: !document.getElementById('net-banner').hidden }));
  check('offline/online events are handled gracefully on mobile', off.online === false && off.banner && on.online === true && !on.banner, JSON.stringify({ off, on }));
  const susp = await page.evaluate(() => new Promise((resolve) => {
    const g = window.__cinderfall.game;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    const hiddenState = { mode: g.mode, firing: g.input.firing };
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
    setTimeout(() => resolve({ hiddenState, mode: g.mode }), 100);
  }));
  check('app suspension / tab switch pauses mobile gameplay', susp.hiddenState.mode === 'paused' && susp.mode === 'paused', JSON.stringify(susp));
  await page.tap('#btn-resume'); await sleep(480);
  await page.evaluate(() => { const g = window.__cinderfall.game; g.player.health = 100; }); await sleep(150);
  await page.evaluate(() => window.__cinderfall.damage(400));
  await sleep(1900);
  s = await state();
  check('mobile campaign game over screen shows with 6 stat tiles', s.mode === 'gameover' && await page.isVisible('#screen-gameover') && (await page.textContent('#go-stage-label')).trim() === 'LIVELLO' && /RICOMINCIA LIVELLO/.test(await page.textContent('#btn-retry-label')) && /^\d+%$/.test((await page.textContent('#go-acc')).trim()) && /^\d+:\d{2}$/.test((await page.textContent('#go-time')).trim()), `${await page.textContent('#go-acc')} | ${await page.textContent('#go-time')}`);
  const retryR = await rect('#btn-retry'); const goMenuR = await rect('#btn-menu-gameover');
  const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('#screen-gameover .go-stats > div')).map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; }));
  const tilesInside = tiles.length === 6 && tiles.every((r) => r.x >= 0 && r.r <= vp.w + 1 && r.y >= 0 && r.b <= vp.h + 1);
  check('mobile game over screen and all 6 stat tiles fit landscape viewport', inside(retryR, vp) && inside(goMenuR, vp) && tilesInside, JSON.stringify({ retryR, tiles: tiles.length }));
  await page.screenshot({ path: `${OUT}/mobile-10-gameover.jpg`, type: 'jpeg', quality: 82 });
  await page.tap('#btn-retry'); await sleep(1000);
  s = await state();
  check('mobile retry restarts level 2 from checkpoint with full health', s.mode === 'playing' && s.level === 2 && s.theme === 'frost' && s.health === 100 && s.score === cp1.totalScore && s.campaign.levelSeed === cp1.levelSeed, JSON.stringify({ mode: s.mode, level: s.level, hp: s.health }));
  check('custom layout still applied after all mode changes', s.layout.preset === 'custom' && Math.abs(s.layout.items.fire.x - savedLayout.items.fire.x) < 1e-6);

  // ============================================================ FPS sample + errors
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
}

// ============================================================ RESPONSIVE AUDITS: 667x375, 568x320, tablet 1024x768
for (const vp of [{ w: 667, h: 375, n: '667x375' }, { w: 568, h: 320, n: '568x320' }, { w: 1024, h: 768, n: 'tablet-1024x768' }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto('http://127.0.0.1:5173/?touch=1&debug=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await sleep(1400);
  await page.evaluate(() => window.__cinderfall.game.setSetting('tutorialDone', true));
  const playR = await page.evaluate(() => { const r = document.getElementById('btn-play').getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; });
  const footerOk = await page.evaluate(() => ['btn-controls', 'btn-settings', 'btn-tutorial', 'btn-fullscreen'].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }));
  check(`${vp.n}: menu CTA + footer fit`, playR.x >= 0 && playR.r <= vp.w + 1 && playR.y >= 0 && playR.b <= vp.h + 1 && footerOk, JSON.stringify(playR));
  await page.screenshot({ path: `${OUT}/mobile-audit-${vp.n}-menu.jpg`, type: 'jpeg', quality: 80 });
  await page.tap('#btn-play'); await sleep(1400);
  const info = await auditLayout(page);
  const prob = layoutProblems(info);
  check(`${vp.n}: all HUD + 7 touch controls inside viewport`, prob.outOfView.length === 0, JSON.stringify(prob.outOfView));
  check(`${vp.n}: no overlaps between controls and HUD blocks`, prob.overlaps.length === 0 && prob.hudOverlaps.length === 0 && prob.topOverlaps.length === 0, JSON.stringify(prob));
  await page.screenshot({ path: `${OUT}/mobile-audit-${vp.n}-play.jpg`, type: 'jpeg', quality: 80 });
  if (vp.n === '667x375') {
    await page.tap('#btn-hud-pause'); await sleep(380);
    const pauseOk = await page.evaluate(() => { const els = ['btn-resume', 'btn-restart-pause', 'btn-settings-pause', 'btn-layout-pause', 'btn-menu-pause', 'btn-fullscreen-pause'].map((id) => document.getElementById(id).getBoundingClientRect()); return els.every((r) => r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1); });
    check('667x375: pause actions fit without clipping', pauseOk);
    await page.tap('#btn-settings-pause'); await sleep(380);
    const setOk = await page.evaluate(() => { const p = document.getElementById('settings-panel').getBoundingClientRect(); const foot = document.querySelector('.settings-foot').getBoundingClientRect(); return p.x >= 0 && p.y >= 0 && p.right <= innerWidth + 1 && p.bottom <= innerHeight + 1 && foot.bottom <= p.bottom + 1 && foot.y >= 0; });
    check('667x375: settings panel + footer buttons fit and body scrolls', setOk);
    await page.screenshot({ path: `${OUT}/mobile-audit-667-settings.jpg`, type: 'jpeg', quality: 80 });
    await page.tap('#btn-open-layout'); await sleep(450);
    const edOk = await page.evaluate(() => { const ids = ['btn-layout-reset', 'btn-layout-done', 'layout-size', 'layout-opacity', 'layout-hide']; return ids.every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }); });
    check('667x375: layout editor toolbar + sliders stay on screen', edOk);
    await page.screenshot({ path: `${OUT}/mobile-audit-667-layout.jpg`, type: 'jpeg', quality: 80 });
    await page.tap('#btn-layout-done'); await sleep(250);
    await page.tap('#btn-settings-close'); await sleep(200);
    await page.tap('#btn-resume'); await sleep(400);
  }
  check(`${vp.n}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

// ============================================================ PORTRAIT MENU EXPERIENCE (390x844)
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto('http://127.0.0.1:5173/?touch=1&debug=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__cinderfall);
  await sleep(1400);
  await page.evaluate(() => window.__cinderfall.game.setSetting('tutorialDone', true));
  const pm = await page.evaluate(() => {
    const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; };
    const ids = ['btn-play', 'btn-arena', 'btn-controls', 'btn-settings', 'btn-tutorial', 'btn-fullscreen'];
    return {
      rotateDisplay: getComputedStyle(document.getElementById('rotate-overlay')).display,
      allVisible: ids.every((id) => vis(document.getElementById(id))),
      allInside: ids.every((id) => inside(document.getElementById(id))),
      noHScroll: document.documentElement.scrollWidth <= innerWidth + 1 && document.getElementById('screen-menu').scrollWidth <= innerWidth + 1,
      logoInside: inside(document.querySelector('.logo')),
    };
  });
  check('portrait phone: menu is usable (no rotate guard), CTA/footer visible, no overflow', pm.rotateDisplay === 'none' && pm.allVisible && pm.allInside && pm.noHScroll && pm.logoInside, JSON.stringify(pm));
  await page.screenshot({ path: `${OUT}/mobile-11-portrait-menu.jpg`, type: 'jpeg', quality: 82 });
  await page.tap('#btn-settings'); await sleep(380);
  const ps = await page.evaluate(() => { const p = document.getElementById('settings-panel').getBoundingClientRect(); return { x: p.x, y: p.y, r: p.right, b: p.bottom, vw: innerWidth, vh: innerHeight }; });
  check('portrait phone: settings modal fits and stacks in one column', ps.x >= -1 && ps.r <= ps.vw + 1 && ps.b <= ps.vh + 1 && await page.evaluate(() => getComputedStyle(document.getElementById('settings-body')).gridTemplateColumns.split(' ').length === 1), JSON.stringify(ps));
  await page.tap('#btn-settings-close'); await sleep(250);
  // starting a run in portrait auto-pauses with the rotate guard
  await page.tap('#btn-play'); await sleep(1200);
  const started = await page.evaluate(() => ({ mode: window.__cinderfall.state().mode, rot: getComputedStyle(document.getElementById('rotate-overlay')).display, pause: !document.getElementById('screen-pause').hidden }));
  check('portrait: starting a run auto-pauses with the rotate guard', started.mode === 'paused' && started.rot === 'flex' && started.pause, JSON.stringify(started));
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(500);
  const land = await page.evaluate(() => ({ rot: getComputedStyle(document.getElementById('rotate-overlay')).display, pause: !document.getElementById('screen-pause').hidden }));
  check('rotating to landscape removes the guard and shows resume', land.rot === 'none' && land.pause, JSON.stringify(land));
  check('portrait scenario: no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.name).join('; '));
await browser.close();
process.exit(failed.length ? 1 : 0);
