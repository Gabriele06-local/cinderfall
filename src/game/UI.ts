import { formatScore } from './math';
import { DEFAULT_SETTINGS } from './config';
import type { CampaignProgress, CrosshairShape, QualityMode, Records, Settings, WeaponId } from './config';
import { getTheme } from './level/themes';
import { LayoutController } from './LayoutController';

export interface UIActions {
  onPlay: () => void;
  onArena: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextLevel: () => void;
  onMenu: () => void;
  onPause: () => void;
  onToggleAudio: () => void;
  onFullscreen: () => void;
  onSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  onResetSettings: () => void;
  onTutorialStart: () => void;
  onTutorialSkip: () => void;
  onLayoutOpen: () => void;
  onLayoutClose: () => void;
  onUiSound: () => void;
}

export interface WeaponHudState {
  id: WeaponId;
  name: string;
  ammo: number;
  magazine: number;
  reloading: boolean;
  reloadRatio: number;
  empty: boolean;
  status: string;
  otherLabel: string;
  accent: string;
}

export interface WaveBannerData {
  eyebrow: string;
  title: string;
  sub: string;
  kind?: 'normal' | 'boss' | 'clear';
  duration?: number;
}

export interface GameOverData {
  score: number;
  stageLabel: string;
  stageValue: number;
  kills: number;
  crits: number;
  maxCombo: number;
  accuracy: number;
  timeSeconds: number;
  badgeText: string | null;
  subtitle: string;
  retryLabel: string;
}

export interface LevelCompleteData {
  level: number;
  themeName: string;
  levelScore: number;
  bonus: number;
  totalScore: number;
  kills: number;
  crits: number;
  maxCombo: number;
  accuracy: number;
  timeSeconds: number;
  isRecord: boolean;
  nextLevel: number;
  nextThemeName: string;
}

export interface KillFeedEntry {
  weapon: string;
  enemy: string;
  score: number;
  crit: boolean;
  combo: number;
  boss?: boolean;
}

export interface TutorialStepView {
  title: string;
  text: string;
  keys: string[];
  target?: string;
}

const QUALITY_LABEL: Record<QualityMode, string> = {
  auto: 'AUTO',
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
  ultra: 'ULTRA',
};

const TOGGLE_KEYS = {
  'set-accel': 'acceleration',
  'set-inverty': 'invertY',
  'set-haptics': 'haptics',
  'set-showfps': 'showFps',
  'set-muted': 'muted',
  'set-hitmarkers': 'hitMarkers',
  'set-damagenumbers': 'damageNumbers',
  'set-killfeed': 'killFeed',
} as const;

type ToggleId = keyof typeof TOGGLE_KEYS;

function $<T extends Element = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as unknown as T;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function formatPct(v: number): string {
  return `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
}

export class UI {
  readonly touch: boolean;
  readonly layout: LayoutController;
  private readonly app = $<HTMLDivElement>('app');
  private readonly loading = $<HTMLElement>('screen-loading');
  private readonly menu = $<HTMLElement>('screen-menu');
  private readonly hud = $<HTMLDivElement>('hud');
  private readonly pause = $<HTMLElement>('screen-pause');
  private readonly gameover = $<HTMLElement>('screen-gameover');
  private readonly levelComplete = $<HTMLElement>('screen-levelcomplete');
  private readonly settingsScreen = $<HTMLElement>('screen-settings');
  private readonly touchControls = $<HTMLDivElement>('touch-controls');
  private readonly controlsPanel = $<HTMLDivElement>('controls-panel');
  private readonly tutorial = $<HTMLElement>('tutorial-overlay');
  private readonly tutorialRing = $<HTMLElement>('tutorial-ring');
  private readonly transitionVeil = $<HTMLElement>('transition-veil');
  private readonly transitionLabel = $<HTMLElement>('transition-label');
  private readonly netBanner = $<HTMLElement>('net-banner');
  private readonly netStatus = $<HTMLElement>('net-status');

  private readonly loadingFill = $<HTMLElement>('loading-fill');
  private readonly loadingPercent = $<HTMLElement>('loading-percent');
  private readonly loadingLabel = $<HTMLElement>('loading-label');
  private readonly loadingTip = $<HTMLElement>('loading-tip');

  private readonly hudStageLabel = $<HTMLElement>('hud-stage-label');
  private readonly hudWaveNum = $<HTMLElement>('hud-wave-num');
  private readonly hudWaveLeft = $<HTMLElement>('hud-enemies-left');
  private readonly hudWaveFill = $<HTMLElement>('hud-wave-fill');
  private readonly hudObjective = $<HTMLElement>('hud-objective');
  private readonly hudObjectiveText = $<HTMLElement>('hud-objective-text');
  private readonly hudObjectiveDist = $<HTMLElement>('hud-objective-dist');
  private readonly hudObjectiveArrow = $<HTMLElement>('hud-objective-arrow');
  private readonly hudScore = $<HTMLElement>('hud-score');
  private readonly hudCombo = $<HTMLElement>('hud-combo');
  private readonly hudComboX = $<HTMLElement>('hud-combo-x');
  private readonly hudComboFill = $<HTMLElement>('hud-combo-fill');
  private readonly hudHealth = $<HTMLElement>('hud-health');
  private readonly hudHealthNum = $<HTMLElement>('hud-health-num');
  private readonly hudHealthFill = $<HTMLElement>('hud-health-fill');
  private readonly bossBar = $<HTMLElement>('boss-bar');
  private readonly bossHpFill = $<HTMLElement>('boss-hp-fill');
  private readonly bossHpPct = $<HTMLElement>('boss-hp-pct');
  private readonly hudDashFill = $<HTMLElement>('hud-dash-fill');
  private readonly hudDashKey = $<HTMLElement>('hud-dash-key');
  private readonly hudWeapon = $<HTMLElement>('hud-weapon');
  private readonly hudWeaponName = $<HTMLElement>('hud-weapon-name');
  private readonly hudAmmo = $<HTMLElement>('hud-ammo');
  private readonly hudAmmoMax = $<HTMLElement>('hud-ammo-max');
  private readonly hudWeaponStatus = $<HTMLElement>('hud-weapon-status');
  private readonly hudReloadFill = $<HTMLElement>('hud-reload-fill');
  private readonly weaponTabs = Array.from(document.querySelectorAll<HTMLElement>('.weapon-tab'));
  private readonly hudCrosshair = $<HTMLElement>('hud-crosshair');
  private readonly chPreview = $<HTMLElement>('ch-preview');
  private readonly hitmarker = $<HTMLElement>('hitmarker');
  private readonly reloadLabel = $<HTMLElement>('reload-label');
  private readonly reloadRingFg = $<SVGCircleElement>('reload-ring-fg');
  private readonly scopeRange = $<HTMLElement>('scope-range');
  private readonly waveBanner = $<HTMLElement>('wave-banner');
  private readonly waveBannerEyebrow = $<HTMLElement>('wave-banner-eyebrow');
  private readonly waveBannerTitle = $<HTMLElement>('wave-banner-title');
  private readonly waveBannerSub = $<HTMLElement>('wave-banner-sub');
  private readonly scoreLayer = $<HTMLElement>('score-layer');
  private readonly damageLayer = $<HTMLElement>('damage-layer');
  private readonly killFeed = $<HTMLElement>('kill-feed');
  private readonly damageVignette = $<HTMLElement>('damage-vignette');
  private readonly lowHealthVignette = $<HTMLElement>('low-health-vignette');
  private readonly dashVignette = $<HTMLElement>('dash-vignette');
  private readonly damageDirs = $<HTMLElement>('damage-dirs');
  private readonly toast = $<HTMLElement>('toast');
  private readonly fpsMeter = $<HTMLElement>('fps-meter');
  private readonly touchDash = $<HTMLButtonElement>('btn-touch-dash');
  private readonly touchSwitchLabel = $<HTMLElement>('touch-switch-label');
  private readonly playKeyHint = $<HTMLElement>('play-key-hint');
  private readonly quickhints = $<HTMLElement>('menu-quickhints');

  private readonly btnControls = $<HTMLButtonElement>('btn-controls');

  private waveBannerTimer = 0;
  private waveBannerOutTimer = 0;
  private toastTimer = 0;
  private veilTimer = 0;
  private reloadRingLen = 2 * Math.PI * 18;
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private tutorialTarget: string | null = null;

  // Cached values to avoid unnecessary DOM writes in the render loop.
  private cache = {
    waveKey: '',
    score: -1,
    comboKey: '',
    health: -1,
    dashKey: '',
    weaponKey: '',
    reloadProgress: -1,
    crosshairKey: '',
    bannerKey: '',
    bossKey: '',
    objectiveKey: '',
    scopeKey: '',
  };

  constructor(private readonly actions: UIActions, touch: boolean) {
    this.touch = touch;
    document.body.classList.toggle('is-touch', touch);
    if (!touch) this.playKeyHint.hidden = false;
    this.layout = new LayoutController({
      onSound: () => this.actions.onUiSound(),
      onClose: () => { this.actions.onLayoutClose(); this.refreshTutorialRing(); },
    });
    this.bind();
    this.bindSettings();
    this.reloadRingFg.style.strokeDasharray = `${this.reloadRingLen}`;
    this.reloadRingFg.style.strokeDashoffset = `${this.reloadRingLen}`;
    this.syncSettings(this.settings);
  }

  // ============================================================ bindings
  private bind(): void {
    const click = (id: string, fn: () => void) => {
      const el = $(id);
      el.addEventListener('click', (e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).blur();
        fn();
      });
    };
    click('btn-play', () => this.actions.onPlay());
    click('btn-arena', () => this.actions.onArena());
    click('btn-resume', () => this.actions.onResume());
    click('btn-restart-pause', () => this.actions.onRestart());
    click('btn-menu-pause', () => this.actions.onMenu());
    click('btn-retry', () => this.actions.onRestart());
    click('btn-menu-gameover', () => this.actions.onMenu());
    click('btn-next-level', () => this.actions.onNextLevel());
    click('btn-menu-levelcomplete', () => this.actions.onMenu());
    click('btn-hud-pause', () => { if (!this.pause.hidden) return; this.actions.onPause(); });
    click('btn-hud-audio', () => this.actions.onToggleAudio());
    for (const id of ['btn-fullscreen', 'btn-fullscreen-pause', 'btn-hud-fullscreen']) click(id, () => this.actions.onFullscreen());
    click('btn-settings', () => this.openSettings());
    click('btn-settings-pause', () => this.openSettings());
    click('btn-settings-close', () => this.closeSettings());
    click('btn-settings-done', () => this.closeSettings());
    click('btn-settings-reset', () => { this.actions.onResetSettings(); });
    click('btn-open-layout', () => this.openLayoutEditor());
    click('btn-layout-pause', () => this.openLayoutEditor());
    click('btn-replay-tutorial', () => { this.closeSettings(); this.actions.onTutorialStart(); });
    click('btn-tutorial', () => this.actions.onTutorialStart());
    click('btn-tutorial-skip', () => this.actions.onTutorialSkip());

    this.btnControls.addEventListener('click', () => {
      if (this.controlsPanel.hidden) this.openControls();
      else this.closeControls();
    });
    $('btn-controls-close').addEventListener('click', () => this.closeControls());

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      if (this.layout.isOpen) {
        e.preventDefault();
        e.stopPropagation();
        this.layout.close();
        this.actions.onUiSound();
      } else if (!this.settingsScreen.hidden) {
        e.preventDefault();
        e.stopPropagation();
        this.closeSettings();
      } else if (!this.controlsPanel.hidden) {
        e.preventDefault();
        e.stopPropagation();
        this.closeControls();
        this.btnControls.focus();
      }
    }, true);
    window.addEventListener('resize', () => this.refreshTutorialRing());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.refreshTutorialRing(), 150));
  }

  private bindSettings(): void {
    const ranges: Array<[string, string, keyof Settings, (v: number) => string]> = [
      ['set-sens-x', 'set-sens-x-val', 'sensitivityX', (v) => v.toFixed(2)],
      ['set-sens-y', 'set-sens-y-val', 'sensitivityY', (v) => v.toFixed(2)],
      ['set-vol-master', 'set-vol-master-val', 'masterVolume', (v) => formatPct(v)],
      ['set-vol-music', 'set-vol-music-val', 'musicVolume', (v) => formatPct(v)],
      ['set-vol-sfx', 'set-vol-sfx-val', 'sfxVolume', (v) => formatPct(v)],
      ['set-ch-size', 'set-ch-size-val', 'crosshairSize', (v) => `${v.toFixed(2)}×`],
      ['set-ch-opacity', 'set-ch-opacity-val', 'crosshairOpacity', (v) => formatPct(v)],
    ];
    for (const [id, outId, key, fmt] of ranges) {
      const input = $<HTMLInputElement>(id);
      const out = $<HTMLOutputElement>(outId);
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v)) return;
        out.textContent = fmt(v);
        this.actions.onSetting(key, v as Settings[typeof key]);
      });
    }

    for (const id of Object.keys(TOGGLE_KEYS) as ToggleId[]) {
      const key = TOGGLE_KEYS[id];
      $(id).addEventListener('click', (e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).blur();
        const next = !this.settings[key];
        this.actions.onSetting(key, next);
      });
    }

    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('#quality-options .chip-option'))) {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quality as QualityMode;
        if (q) this.actions.onSetting('quality', q);
      });
    }
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('#crosshair-shapes .chip-option'))) {
      btn.addEventListener('click', () => {
        const s = btn.dataset.shape as CrosshairShape;
        if (s) this.actions.onSetting('crosshairShape', s);
      });
    }
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('#crosshair-colors .swatch[data-color]'))) {
      btn.addEventListener('click', () => {
        const c = btn.dataset.color;
        if (c) this.actions.onSetting('crosshairColor', c);
      });
    }
    const colorInput = $<HTMLInputElement>('set-ch-color');
    colorInput.addEventListener('input', () => {
      this.actions.onSetting('crosshairColor', colorInput.value.toLowerCase());
    });
  }

  // ============================================================ modals
  private openControls(): void {
    this.controlsPanel.hidden = false;
    this.btnControls.setAttribute('aria-expanded', 'true');
    $('btn-controls-close').focus();
  }

  closeControls(): void {
    if (this.controlsPanel.hidden) return;
    this.controlsPanel.hidden = true;
    this.btnControls.setAttribute('aria-expanded', 'false');
  }

  get controlsOpen(): boolean {
    return !this.controlsPanel.hidden;
  }

  get settingsOpen(): boolean {
    return !this.settingsScreen.hidden;
  }

  get modalOpen(): boolean {
    return !this.settingsScreen.hidden || !this.controlsPanel.hidden || this.layout.isOpen;
  }

  openSettings(): void {
    if (this.controlsPanel.hidden === false) this.closeControls();
    this.settingsScreen.hidden = false;
    document.body.classList.add('is-settings-open');
    this.syncSettings(this.settings);
    window.setTimeout(() => $('btn-settings-close').focus({ preventScroll: true }), 30);
  }

  closeSettings(): void {
    if (this.settingsScreen.hidden) return;
    this.settingsScreen.hidden = true;
    document.body.classList.remove('is-settings-open');
    this.blurActive();
  }

  openLayoutEditor(): void {
    if (!this.controlsPanel.hidden) this.closeControls();
    this.actions.onLayoutOpen();
    this.layout.open();
  }

  blurActive(): void {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') active.blur();
  }

  // ============================================================ loading
  setLoading(progress: number, label?: string): void {
    const p = Math.max(0, Math.min(1, progress));
    const pct = Math.round(p * 100);
    this.loadingFill.style.width = `${pct}%`;
    this.loadingPercent.textContent = `${pct}%`;
    if (label) this.loadingLabel.textContent = label;
    const tips = [
      'Suggerimento: colpisci il nucleo luminoso per infliggere danni critici.',
      'Suggerimento: puoi ruotare la visuale mentre tieni premuto FUOCO: prova con mouse o secondo dito.',
      'Suggerimento: lo Shotgun si rigenera col tempo. Sfoggalo a distanza ravvicinata.',
      'Suggerimento: lo Sniper trapassa i nemici allineati. Mira al nucleo con il tasto destro o MIRA.',
      'Suggerimento: ogni livello è generato proceduralmente. I progressi vengono salvati da soli.',
      'Suggerimento: da Impostazioni puoi cambiare mirino, sensibilità, inversione asse e layout HUD.',
    ];
    this.loadingTip.textContent = tips[Math.floor(Math.random() * tips.length)];
  }

  finishLoading(): void {
    this.loading.classList.add('is-fading');
    window.setTimeout(() => { this.loading.hidden = true; }, 620);
  }

  // ============================================================ settings / records / campaign
  syncSettings(settings: Settings): void {
    this.settings = { ...settings };
    const setRange = (id: string, outId: string, v: number, fmt: (n: number) => string) => {
      const input = $<HTMLInputElement>(id);
      input.value = String(v);
      $(outId).textContent = fmt(v);
    };
    setRange('set-sens-x', 'set-sens-x-val', settings.sensitivityX, (v) => v.toFixed(2));
    setRange('set-sens-y', 'set-sens-y-val', settings.sensitivityY, (v) => v.toFixed(2));
    setRange('set-vol-master', 'set-vol-master-val', settings.masterVolume, formatPct);
    setRange('set-vol-music', 'set-vol-music-val', settings.musicVolume, formatPct);
    setRange('set-vol-sfx', 'set-vol-sfx-val', settings.sfxVolume, formatPct);
    setRange('set-ch-size', 'set-ch-size-val', settings.crosshairSize, (v) => `${v.toFixed(2)}×`);
    setRange('set-ch-opacity', 'set-ch-opacity-val', settings.crosshairOpacity, formatPct);
    for (const id of Object.keys(TOGGLE_KEYS) as ToggleId[]) {
      const key = TOGGLE_KEYS[id];
      const btn = $(id);
      const on = !!settings[key];
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-checked', String(on));
    }
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('#quality-options .chip-option'))) {
      const active = btn.dataset.quality === settings.quality;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      if (active) btn.dataset.label = QUALITY_LABEL[settings.quality];
    }
    document.body.classList.toggle('is-muted', settings.muted);
    this.applyCrosshair(settings);
  }

  /** Applies crosshair customization to the live HUD and the settings preview. */
  applyCrosshair(settings: Settings): void {
    for (const el of [this.hudCrosshair, this.chPreview]) {
      el.classList.remove('shape-cross', 'shape-dot', 'shape-circle', 'shape-chevron');
      el.classList.add(`shape-${settings.crosshairShape}`);
      el.style.setProperty('--ch-color', settings.crosshairColor);
      el.style.setProperty('--ch-size', String(settings.crosshairSize));
      el.style.setProperty('--ch-opacity', String(settings.crosshairOpacity));
    }
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('#crosshair-shapes .chip-option'))) {
      const active = btn.dataset.shape === settings.crosshairShape;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('#crosshair-colors .swatch[data-color]'))) {
      const active = (btn.dataset.color || '').toLowerCase() === settings.crosshairColor.toLowerCase();
      btn.classList.toggle('is-active', active);
    }
    const colorInput = $<HTMLInputElement>('set-ch-color');
    if (colorInput.value.toLowerCase() !== settings.crosshairColor.toLowerCase()) colorInput.value = settings.crosshairColor;
  }

  syncRecords(records: Records): void {
    $('menu-highscore').textContent = formatScore(records.highScore);
    $('menu-bestwave').textContent = records.bestWave > 0 ? String(records.bestWave).padStart(2, '0') : '—';
    $('menu-totalkills').textContent = formatScore(records.totalKills);
  }

  /** Updates the primary campaign CTA and progress strip in the menu. */
  syncCampaign(progress: CampaignProgress): void {
    const level = Math.max(1, progress.currentLevel);
    const theme = getTheme(level);
    const hasProgress = progress.levelSeed > 0 || progress.currentLevel > 1 || progress.totalScore > 0 || progress.bossesDefeated > 0 || progress.unlockedLevel > 1;
    const label = $('btn-play-label');
    if (hasProgress) label.textContent = `CONTINUA · LIV. ${String(level).padStart(2, '0')}`;
    else label.textContent = 'GIOCA CAMPAGNA';
    const text = $('menu-progress-text');
    if (hasProgress) {
      text.textContent = `CAMPAGNA · LIVELLO ${String(level).padStart(2, '0')} — ${theme.name} · ${formatScore(progress.totalScore)} PT · BOSS ${progress.bossesDefeated}`;
    } else {
      text.textContent = '3 ARMI · MAPPE PROCEDURALI · BOSS OCCASIONALI · SALVATAGGIO AUTOMATICO';
    }
  }

  setFullscreenButtonLabels(active: boolean, pseudo = false): void {
    const text = active ? 'ESCI FULLSCREEN' : 'SCHERMO INTERO';
    const label = $('btn-fullscreen-label');
    if (label) label.textContent = text;
    for (const el of document.querySelectorAll<HTMLElement>('.btn-fullscreen-label')) el.textContent = text;
    const hud = $('btn-hud-fullscreen');
    hud.setAttribute('aria-label', active ? 'Esci da schermo intero' : 'Attiva schermo intero');
    $('btn-fullscreen').setAttribute('aria-pressed', String(active));
    $('btn-fullscreen-pause').setAttribute('aria-pressed', String(active));
    hud.setAttribute('aria-pressed', String(active));
    document.body.classList.toggle('is-fullscreen', active && !pseudo);
    document.body.classList.toggle('is-pseudo-fullscreen', active && pseudo);
  }

  setOffline(offline: boolean): void {
    this.netBanner.hidden = !offline;
    this.netStatus.hidden = !offline;
  }

  // ============================================================ screens
  private hideOverlays(): void {
    this.pause.hidden = true;
    this.gameover.hidden = true;
    this.levelComplete.hidden = true;
    this.controlsPanel.hidden = true;
    this.btnControls.setAttribute('aria-expanded', 'false');
    this.settingsScreen.hidden = true;
    document.body.classList.remove('is-settings-open');
    if (this.layout.isOpen) this.layout.close();
    this.hideTutorial();
  }

  /** Re-enables the in-play flags (scroll/zoom lock, HUD states) when resuming from pause. */
  setPlayingActive(playing: boolean): void {
    this.setPlayingFlags(playing);
  }

  private setPlayingFlags(playing: boolean): void {
    document.body.classList.toggle('is-playing', playing);
    document.documentElement.classList.toggle('is-playing', playing);
  }

  private hideToast(): void {
    window.clearTimeout(this.toastTimer);
    this.toast.classList.remove('is-visible');
  }

  /** Curated quick fade used between menu / levels / retry. Non-blocking (pointer-events: none). */
  playTransition(label = ''): void {
    this.transitionLabel.textContent = label;
    this.transitionVeil.classList.remove('is-active');
    void this.transitionVeil.offsetWidth;
    this.transitionVeil.classList.add('is-active');
    window.clearTimeout(this.veilTimer);
    this.veilTimer = window.setTimeout(() => this.transitionVeil.classList.remove('is-active'), 920);
  }

  showMenu(): void {
    this.hideOverlays();
    this.hideToast();
    this.hud.hidden = true;
    this.touchControls.hidden = true;
    this.menu.hidden = false;
    this.app.dataset.mode = 'menu';
    this.setPlayingFlags(false);
    document.body.classList.remove('is-scoped');
    this.blurActive();
    this.setGameplayFx(0, false, false);
    this.clearKillFeed();
  }

  showGameplay(): void {
    this.hideOverlays();
    this.hideToast();
    this.menu.hidden = true;
    this.hud.hidden = false;
    this.touchControls.hidden = !this.touch;
    this.app.dataset.mode = 'playing';
    this.setPlayingFlags(true);
    this.blurActive();
    this.cache.waveKey = '';
    this.cache.score = -1;
    this.cache.comboKey = '';
    this.cache.health = -1;
    this.cache.dashKey = '';
    this.cache.weaponKey = '';
    this.cache.reloadProgress = -1;
    this.cache.crosshairKey = '';
    this.cache.bossKey = '';
    this.cache.objectiveKey = '';
    this.bossBar.hidden = true;
    this.hudObjective.hidden = true;
    document.body.classList.remove('is-scoped');
    this.clearKillFeed();
    this.layout.apply();
  }

  showPause(): void {
    this.pause.hidden = false;
    this.tutorial.style.visibility = 'hidden';
    this.app.dataset.mode = 'paused';
    this.setPlayingFlags(false);
    window.setTimeout(() => $('btn-resume').focus({ preventScroll: true }), 30);
  }

  hidePause(): void {
    this.pause.hidden = true;
    this.tutorial.style.visibility = '';
    this.settingsScreen.hidden = true;
    document.body.classList.remove('is-settings-open');
    if (this.layout.isOpen) this.layout.close();
    this.blurActive();
  }

  showGameOver(data: GameOverData): void {
    this.hideOverlays();
    this.hideToast();
    this.hud.hidden = true;
    this.touchControls.hidden = true;
    this.gameover.hidden = false;
    this.app.dataset.mode = 'gameover';
    this.setPlayingFlags(false);
    document.body.classList.remove('is-scoped');
    $('go-score').textContent = formatScore(data.score);
    $('go-stage-label').textContent = data.stageLabel;
    $('go-stage-val').textContent = String(data.stageValue).padStart(2, '0');
    $('go-kills').textContent = formatScore(data.kills);
    $('go-acc').textContent = formatPct(data.accuracy);
    $('go-crits').textContent = formatScore(data.crits);
    $('go-combo').textContent = `x${data.maxCombo}`;
    $('go-time').textContent = formatTime(data.timeSeconds);
    $('gameover-sub').textContent = data.subtitle;
    const badge = $('go-record');
    badge.hidden = !data.badgeText;
    if (data.badgeText) badge.textContent = `◆ ${data.badgeText} ◆`;
    $('btn-retry-label').textContent = data.retryLabel;
    window.setTimeout(() => $('btn-retry').focus({ preventScroll: true }), 40);
  }

  showLevelComplete(data: LevelCompleteData): void {
    this.hideOverlays();
    this.hideToast();
    this.hud.hidden = true;
    this.touchControls.hidden = true;
    this.levelComplete.hidden = false;
    this.app.dataset.mode = 'levelcomplete';
    this.setPlayingFlags(false);
    document.body.classList.remove('is-scoped');
    $('lc-title').textContent = `LIVELLO ${String(data.level).padStart(2, '0')} COMPLETATO`;
    $('lc-sub').textContent = `${data.themeName} · Portale attraversato`;
    $('lc-score').textContent = formatScore(data.levelScore);
    $('lc-bonus').textContent = `+${formatScore(data.bonus)}`;
    $('lc-total').textContent = formatScore(data.totalScore);
    $('lc-kills').textContent = formatScore(data.kills);
    $('lc-acc').textContent = formatPct(data.accuracy);
    $('lc-crits').textContent = `${formatScore(data.crits)} · x${data.maxCombo}`;
    $('lc-time').textContent = formatTime(data.timeSeconds);
    $('lc-badge').hidden = !data.isRecord;
    $('lc-next').textContent = `PROSSIMO SETTORE · ${data.nextThemeName} · LIVELLO ${String(data.nextLevel).padStart(2, '0')}`;
    window.setTimeout(() => $('btn-next-level').focus({ preventScroll: true }), 40);
  }

  clearWaveBanner(): void {
    window.clearTimeout(this.waveBannerTimer);
    window.clearTimeout(this.waveBannerOutTimer);
    this.waveBanner.hidden = true;
    this.waveBanner.classList.remove('is-out');
    this.cache.bannerKey = '';
  }

  // ============================================================ tutorial overlay
  showTutorialStep(step: TutorialStepView, index: number, total: number): void {
    this.tutorial.hidden = false;
    $('tutorial-eyebrow').textContent = `TUTORIAL · ${index + 1}/${total}`;
    $('tutorial-title').textContent = step.title;
    $('tutorial-text').textContent = step.text;
    const keys = $('tutorial-keys');
    keys.innerHTML = '';
    for (const k of step.keys) {
      const kb = document.createElement('kbd');
      kb.textContent = k;
      keys.appendChild(kb);
    }
    const dots = $('tutorial-dots');
    dots.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const d = document.createElement('i');
      d.className = i < index ? 'is-done' : i === index ? 'is-current' : '';
      dots.appendChild(d);
    }
    this.tutorialTarget = step.target ?? null;
    this.refreshTutorialRing();
  }

  refreshTutorialRing(): void {
    if (this.tutorial.hidden || !this.tutorialTarget) {
      this.tutorialRing.classList.remove('is-visible');
      return;
    }
    const el = document.querySelector(this.tutorialTarget);
    if (!el) {
      this.tutorialRing.classList.remove('is-visible');
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) {
      this.tutorialRing.classList.remove('is-visible');
      return;
    }
    const pad = 10;
    this.tutorialRing.style.left = `${r.left - pad}px`;
    this.tutorialRing.style.top = `${r.top - pad}px`;
    this.tutorialRing.style.width = `${r.width + pad * 2}px`;
    this.tutorialRing.style.height = `${r.height + pad * 2}px`;
    this.tutorialRing.classList.add('is-visible');
  }

  hideTutorial(): void {
    this.tutorial.hidden = true;
    this.tutorialTarget = null;
    this.tutorialRing.classList.remove('is-visible');
  }

  // ============================================================ HUD
  setWave(wave: number, remaining: number, total: number, isBoss: boolean, stageLabel = 'ONDATA'): void {
    const defeat = total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 1;
    const key = `${stageLabel}|${wave}|${remaining}|${total}|${isBoss ? 1 : 0}`;
    if (key === this.cache.waveKey) return;
    this.cache.waveKey = key;
    this.hudStageLabel.textContent = stageLabel;
    this.hudWaveNum.textContent = `${String(wave).padStart(2, '0')}${isBoss ? ' α' : ''}`;
    this.hudWaveLeft.textContent = String(Math.max(0, remaining));
    this.hudWaveFill.style.transform = `scaleX(${defeat})`;
  }

  setObjective(visible: boolean, text: string, distanceMeters: number, relativeAngle: number, exitActive: boolean): void {
    const dist = Math.max(0, Math.round(distanceMeters));
    const angleStep = Math.round((relativeAngle / Math.PI) * 36) / 36;
    const key = `${visible}|${text}|${dist}|${angleStep}|${exitActive}`;
    if (key === this.cache.objectiveKey) return;
    this.cache.objectiveKey = key;
    this.hudObjective.hidden = !visible;
    if (!visible) return;
    this.hudObjectiveText.textContent = text;
    this.hudObjectiveDist.textContent = exitActive ? `${dist}m` : '';
    this.hudObjective.classList.toggle('is-exit', exitActive);
    this.hudObjectiveArrow.style.transform = `rotate(${relativeAngle}rad)`;
  }

  setScore(score: number, bump = false): void {
    if (score === this.cache.score) return;
    this.cache.score = score;
    this.hudScore.textContent = formatScore(score);
    if (bump) {
      this.hudScore.classList.remove('is-bump');
      void this.hudScore.offsetWidth;
      this.hudScore.classList.add('is-bump');
    }
  }

  setCombo(multiplier: number, active: boolean, timerRatio: number, pop = false): void {
    const show = active && multiplier >= 2;
    const ratio = Math.round(timerRatio * 40) / 40;
    const key = `${show}|${multiplier}|${ratio}|${pop}`;
    if (key === this.cache.comboKey) return;
    this.cache.comboKey = key;
    this.hudCombo.hidden = !show;
    if (!show) return;
    this.hudComboX.textContent = `x${multiplier}`;
    this.hudComboFill.style.transform = `scaleX(${Math.max(0, Math.min(1, timerRatio))})`;
    if (pop) {
      this.hudCombo.classList.remove('is-pop');
      void this.hudCombo.offsetWidth;
      this.hudCombo.classList.add('is-pop');
    }
  }

  setHealth(hp: number, max: number): void {
    const hpInt = Math.round(hp);
    if (hpInt === this.cache.health) return;
    this.cache.health = hpInt;
    const ratio = Math.max(0, Math.min(1, hp / max));
    this.hudHealthFill.style.transform = `scaleX(${ratio})`;
    this.hudHealthNum.textContent = String(Math.max(0, hpInt));
    const low = ratio <= 0.32;
    this.hudHealth.classList.toggle('is-low', low && hpInt > 0);
    this.lowHealthVignette.classList.toggle('is-low', low && hpInt > 0);
  }

  setBoss(active: boolean, ratio: number): void {
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    const key = `${active}|${pct}`;
    if (key === this.cache.bossKey) return;
    this.cache.bossKey = key;
    this.bossBar.hidden = !active;
    if (!active) return;
    this.bossHpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    this.bossHpPct.textContent = `${pct}%`;
  }

  setDash(ratio: number, cooling: boolean): void {
    const r = Math.round(Math.max(0, Math.min(1, ratio)) * 50) / 50;
    const key = `${r}|${cooling}`;
    if (key === this.cache.dashKey) return;
    this.cache.dashKey = key;
    this.hudDashFill.style.transform = `scaleX(${r})`;
    this.touchDash.style.setProperty('--cd', String(r));
    this.touchDash.classList.toggle('is-cooling', cooling);
  }

  setWeapon(state: WeaponHudState): void {
    const key = `${state.id}|${state.ammo}|${state.magazine}|${state.reloading}|${state.empty}|${state.status}|${state.otherLabel}`;
    if (key !== this.cache.weaponKey) {
      this.cache.weaponKey = key;
      this.hudWeapon.classList.toggle('weapon-assault', state.id === 'assault');
      this.hudWeapon.classList.toggle('weapon-shotgun', state.id === 'shotgun');
      this.hudWeapon.classList.toggle('weapon-sniper', state.id === 'sniper');
      this.hudWeapon.classList.toggle('is-reloading', state.reloading);
      this.hudWeapon.classList.toggle('is-empty', state.empty && !state.reloading);
      this.hudWeaponName.textContent = state.name;
      this.hudAmmo.textContent = String(state.ammo);
      this.hudAmmoMax.textContent = String(state.magazine);
      this.hudWeaponStatus.textContent = state.status;
      this.hudWeapon.style.setProperty('--w-accent', state.accent);
      this.touchSwitchLabel.textContent = state.otherLabel;
      for (const tab of this.weaponTabs) {
        tab.classList.toggle('is-active', tab.dataset.weapon === state.id);
      }
    }
    const progress = state.reloading ? Math.max(0, Math.min(1, state.reloadRatio)) : 0;
    const rounded = Math.round(progress * 60) / 60;
    if (rounded !== this.cache.reloadProgress || state.reloading !== this.reloadLabelVisible) {
      this.cache.reloadProgress = rounded;
      this.reloadLabelVisible = state.reloading;
      this.hudWeapon.style.setProperty('--reload-progress', String(progress));
      this.hudReloadFill.style.transform = `scaleX(${progress})`;
      this.reloadLabel.hidden = !state.reloading;
      this.hudCrosshair.classList.toggle('is-reloading', state.reloading);
      this.reloadRingFg.style.strokeDashoffset = `${this.reloadRingLen * (1 - progress)}`;
    }
    if (state.id !== this.lastWeaponId) {
      this.lastWeaponId = state.id;
      this.reloadLabelVisible = state.reloading;
      this.hudCrosshair.classList.toggle('is-reloading', state.reloading);
      this.reloadLabel.hidden = !state.reloading;
      if (!state.reloading) {
        this.hudWeapon.style.setProperty('--reload-progress', '0');
        this.hudReloadFill.style.transform = 'scaleX(0)';
        this.reloadRingFg.style.strokeDashoffset = `${this.reloadRingLen}`;
        this.cache.reloadProgress = 0;
      }
    }
  }
  private reloadLabelVisible = false;
  private lastWeaponId: WeaponId | '' = '';

  setScoped(scoped: boolean, rangeText = '—'): void {
    const key = `${scoped}|${rangeText}`;
    if (key === this.cache.scopeKey) return;
    this.cache.scopeKey = key;
    document.body.classList.toggle('is-scoped', scoped);
    if (scoped) this.scopeRange.textContent = rangeText;
  }

  setCrosshair(aiming: boolean, firing: boolean, hidden: boolean): void {
    const key = `${aiming}|${firing}|${hidden}`;
    if (key === this.cache.crosshairKey) return;
    this.cache.crosshairKey = key;
    this.hudCrosshair.classList.toggle('is-aiming', aiming);
    this.hudCrosshair.classList.toggle('is-firing', firing);
    this.hudCrosshair.classList.toggle('is-hidden', hidden);
  }

  hitMarker(kind: 'hit' | 'crit' | 'kill'): void {
    if (!this.settings.hitMarkers) return;
    const el = this.hitmarker;
    el.classList.remove('is-hit', 'is-crit', 'is-kill');
    void el.offsetWidth;
    el.classList.add(kind === 'kill' ? 'is-kill' : kind === 'crit' ? 'is-crit' : 'is-hit');
  }

  /** Floating damage number at viewport coordinates. */
  damageNumber(x: number, y: number, amount: number, kind: 'normal' | 'crit' | 'kill' = 'normal'): void {
    if (!this.settings.damageNumbers) return;
    const value = Math.round(amount);
    if (value <= 0) return;
    if (this.damageLayer.childElementCount > 28) this.damageLayer.firstElementChild?.remove();
    const el = document.createElement('span');
    el.className = `dmg-num${kind === 'crit' ? ' is-crit' : kind === 'kill' ? ' is-kill' : ''}`;
    el.textContent = String(value);
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    el.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 38)}px`);
    this.damageLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 760);
  }

  addKillFeed(entry: KillFeedEntry): void {
    if (!this.settings.killFeed) return;
    const row = document.createElement('div');
    row.className = `kill-item${entry.crit ? ' is-crit' : ''}${entry.boss ? ' is-boss' : ''}`;
    const weapon = document.createElement('b');
    weapon.textContent = entry.weapon;
    const arrow = document.createElement('i');
    arrow.textContent = '▸';
    const enemy = document.createElement('span');
    enemy.textContent = entry.enemy;
    const score = document.createElement('strong');
    score.textContent = `+${formatScore(entry.score)}`;
    row.append(weapon, arrow, enemy);
    if (entry.crit) {
      const em = document.createElement('em');
      em.textContent = 'CRIT';
      row.append(em);
    }
    if (entry.combo > 1) {
      const combo = document.createElement('u');
      combo.textContent = `×${entry.combo}`;
      row.append(combo);
    }
    row.append(score);
    this.killFeed.prepend(row);
    while (this.killFeed.childElementCount > 5) this.killFeed.lastElementChild?.remove();
    window.setTimeout(() => {
      row.classList.add('is-out');
      window.setTimeout(() => row.remove(), 260);
    }, 3600);
  }

  clearKillFeed(): void {
    this.killFeed.innerHTML = '';
    this.damageLayer.innerHTML = '';
  }

  scorePop(text: string, kind: 'score' | 'crit' | 'pickup' = 'score'): void {
    const el = document.createElement('span');
    el.className = `score-pop${kind === 'crit' ? ' is-crit' : kind === 'pickup' ? ' is-pickup' : ''}`;
    el.textContent = text;
    el.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 90)}px`);
    el.style.top = `${44 + Math.round((Math.random() - 0.5) * 6)}%`;
    this.scoreLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 950);
  }

  showWaveBanner(data: WaveBannerData): void {
    window.clearTimeout(this.waveBannerTimer);
    window.clearTimeout(this.waveBannerOutTimer);
    this.waveBanner.hidden = false;
    this.waveBanner.classList.remove('is-out', 'is-boss', 'is-clear');
    if (data.kind === 'boss') this.waveBanner.classList.add('is-boss');
    if (data.kind === 'clear') this.waveBanner.classList.add('is-clear');
    this.waveBannerEyebrow.textContent = data.eyebrow;
    this.waveBannerTitle.textContent = data.title;
    this.waveBannerSub.textContent = data.sub;
    // restart entry animation
    const anim = this.waveBanner.style.animation;
    this.waveBanner.style.animation = 'none';
    void this.waveBanner.offsetWidth;
    this.waveBanner.style.animation = anim || '';
    const duration = data.duration ?? 2300;
    this.waveBannerTimer = window.setTimeout(() => {
      this.waveBanner.classList.add('is-out');
      this.waveBannerOutTimer = window.setTimeout(() => { this.waveBanner.hidden = true; }, 380);
    }, duration);
  }

  // ============================================================ fx
  setGameplayFx(damageFlash: number, dashActive: boolean, lowHealth: boolean): void {
    this.damageVignette.style.opacity = String(Math.max(0, Math.min(1, damageFlash)));
    this.dashVignette.classList.toggle('is-active', dashActive);
    this.lowHealthVignette.classList.toggle('is-low', lowHealth);
  }

  damageDirection(relativeAngle: number): void {
    const el = document.createElement('div');
    el.className = 'damage-dir';
    el.style.transform = `rotate(${relativeAngle}rad)`;
    this.damageDirs.appendChild(el);
    window.setTimeout(() => el.remove(), 900);
  }

  showToast(text: string): void {
    window.clearTimeout(this.toastTimer);
    this.toast.textContent = text;
    this.toast.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('is-visible'), 1700);
  }

  setFps(fps: number, visible: boolean): void {
    this.fpsMeter.hidden = !visible;
    if (visible) this.fpsMeter.textContent = `${Math.round(fps)} FPS`;
  }

  setDebugHints(): void {
    if (this.touch) {
      this.hudDashKey.hidden = true;
      this.quickhints.hidden = true;
    }
  }

  /** Keeps the active layout pinned inside the safe area on resize / rotation. */
  handleResize(): void {
    this.layout.apply();
    this.refreshTutorialRing();
  }
}
