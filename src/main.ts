import '@fontsource-variable/oxanium/index.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import './style.css';
import { UI } from './game/UI';
import { Game, detectTouch } from './game/Game';
import type { EnemyKind } from './game/config';

const isTouch = detectTouch();

let game: Game | null = null;

const ui = new UI(
  {
    onPlay: () => game?.startCampaign(),
    onArena: () => game?.startArena(),
    onResume: () => game?.resume(),
    onRestart: () => game?.restartCurrent(),
    onNextLevel: () => game?.startNextLevel(),
    onMenu: () => game?.enterMenu(),
    onPause: () => game?.pause(),
    onToggleAudio: () => game?.toggleAudio(),
    onFullscreen: () => game?.toggleFullscreen(),
    onSetting: (key, value) => game?.setSetting(key, value),
    onResetSettings: () => game?.resetSettings(),
    onTutorialStart: () => game?.startTutorial('menu'),
    onTutorialSkip: () => game?.skipTutorial(),
    onLayoutOpen: () => game?.onLayoutOpen(),
    onLayoutClose: () => game?.onLayoutClose(),
    onUiSound: () => game?.uiSound(),
  },
  isTouch,
);

async function boot(): Promise<void> {
  ui.setLoading(0.01, 'AVVIO SISTEMA');
  try {
    const instance = await Game.create(ui, isTouch, (p, label) => ui.setLoading(p, label));
    game = instance;

    // Debug / QA hooks (not used by regular gameplay).
    (window as unknown as Record<string, unknown>).__cinderfall = {
      game: instance,
      ui,
      start: () => instance.startArena(),
      campaign: () => instance.startCampaign(),
      arena: () => instance.startArena(),
      level: (n: number) => instance.debugStartLevel(n),
      next: () => instance.startNextLevel(),
      restart: () => instance.restartCurrent(),
      menu: () => instance.enterMenu(),
      state: () => instance.getDebugState(),
      spawn: (kind: EnemyKind, x?: number, z?: number, boss = false) => instance.debugSpawn(kind, x, z, boss),
      damage: (n: number) => instance.debugDamage(n),
      killAll: () => instance.debugKillAll(),
      setScore: (v: number) => instance.debugSetScore(v),
      look: (yaw: number, pitch: number) => instance.debugLook(yaw, pitch),
      teleport: (x: number, z: number) => instance.debugTeleport(x, z),
      cycleQuality: () => instance.debugCycleQuality(),
      fullscreen: () => instance.toggleFullscreen(),
      tutorial: (returnTo: 'campaign' | 'menu' = 'menu') => instance.startTutorial(returnTo),
      skipTutorial: () => instance.skipTutorial(),
    };

    ui.syncSettings(instance.settings);
    ui.syncRecords(instance.records);
    instance.enterMenu();
    ui.setLoading(1, 'PRONTO');
    window.setTimeout(() => {
      ui.finishLoading();
    }, 260);
  } catch (err) {
    console.error('CINDERFALL boot error', err);
    const label = document.getElementById('loading-label');
    const tip = document.getElementById('loading-tip');
    const pct = document.getElementById('loading-percent');
    if (pct) pct.textContent = '!';
    if (label) label.textContent = 'ERRORE DI CARICAMENTO';
    if (tip) {
      tip.textContent = 'Impossibile avviare il motore 3D. Verifica che WebGL2 sia attivo nel browser e ricarica la pagina.';
      tip.style.color = '#ff8a9b';
    }
    const bar = document.getElementById('loading-fill');
    if (bar) bar.style.background = '#ff4567';
  }
}

void boot();
