import { formatScore } from './math';
import type { QualityMode, Records, Settings, WeaponId } from './config';
export interface UIActions {
  onPlay: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onPause: () => void;
  onToggleAudio: () => void;
  onCycleQuality: () => void;
  onFullscreen: () => void;
  onSensitivity: (value: number) => void;
}

export interface WeaponHudState {
  id: WeaponId;
  ammo: number;
  magazine: number;
  reloading: boolean;
  reloadRatio: number; // 0..1 progress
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
  wave: number;
  kills: number;
  crits: number;
  maxCombo: number;
  isRecord: boolean;
  subtitle: string;
}

const QUALITY_LABEL: Record<QualityMode, string> = {
  auto: 'AUTO',
  high: 'ALTA',
  medium: 'MEDIA',
  low: 'BASSA',
};

function $<T extends Element = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as unknown as T;
}

export class UI {
  readonly touch: boolean;
  private readonly app = $<HTMLDivElement>('app');
  private readonly loading = $<HTMLElement>('screen-loading');
  private readonly menu = $<HTMLElement>('screen-menu');
  private readonly hud = $<HTMLDivElement>('hud');
  private readonly pause = $<HTMLElement>('screen-pause');
  private readonly gameover = $<HTMLElement>('screen-gameover');
  private readonly touchControls = $<HTMLDivElement>('touch-controls');
  private readonly controlsPanel = $<HTMLDivElement>('controls-panel');

  private readonly loadingFill = $<HTMLElement>('loading-fill');
  private readonly loadingPercent = $<HTMLElement>('loading-percent');
  private readonly loadingLabel = $<HTMLElement>('loading-label');
  private readonly loadingTip = $<HTMLElement>('loading-tip');

  private readonly hudWaveNum = $<HTMLElement>('hud-wave-num');
  private readonly hudWaveLeft = $<HTMLElement>('hud-enemies-left');
  private readonly hudWaveFill = $<HTMLElement>('hud-wave-fill');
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
  private readonly hitmarker = $<HTMLElement>('hitmarker');
  private readonly reloadLabel = $<HTMLElement>('reload-label');
  private readonly reloadRingFg = $<SVGCircleElement>('reload-ring-fg');
  private readonly waveBanner = $<HTMLElement>('wave-banner');
  private readonly waveBannerEyebrow = $<HTMLElement>('wave-banner-eyebrow');
  private readonly waveBannerTitle = $<HTMLElement>('wave-banner-title');
  private readonly waveBannerSub = $<HTMLElement>('wave-banner-sub');
  private readonly scoreLayer = $<HTMLElement>('score-layer');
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
  private readonly sensitivity = $<HTMLInputElement>('sensitivity');
  private readonly sensitivityValue = $<HTMLOutputElement>('sensitivity-value');

  private waveBannerTimer = 0;
  private waveBannerOutTimer = 0;
  private toastTimer = 0;
  private reloadRingLen = 2 * Math.PI * 18;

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
  };

  constructor(private readonly actions: UIActions, touch: boolean) {
    this.touch = touch;
    document.body.classList.toggle('is-touch', touch);
    if (touch) {
      document.body.classList.add('is-touch');
    }
    if (!touch) {
      this.playKeyHint.hidden = false;
    }
    this.bind();
    this.reloadRingFg.style.strokeDasharray = `${this.reloadRingLen}`;
    this.reloadRingFg.style.strokeDashoffset = `${this.reloadRingLen}`;
  }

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
    click('btn-resume', () => this.actions.onResume());
    click('btn-restart-pause', () => this.actions.onRestart());
    click('btn-menu-pause', () => this.actions.onMenu());
    click('btn-retry', () => this.actions.onRestart());
    click('btn-menu-gameover', () => this.actions.onMenu());
    click('btn-hud-pause', () => { if (!this.pause.hidden) return; this.actions.onPause(); });
    for (const id of ['btn-quality', 'btn-quality-pause']) click(id, () => this.actions.onCycleQuality());
    for (const id of ['btn-audio', 'btn-audio-pause', 'btn-hud-audio']) click(id, () => this.actions.onToggleAudio());
    click('btn-fullscreen', () => this.actions.onFullscreen());

    this.btnControls.addEventListener('click', () => {
      if (this.controlsPanel.hidden) this.openControls();
      else this.closeControls();
    });
    $('btn-controls-close').addEventListener('click', () => this.closeControls());

    this.sensitivity.addEventListener('input', () => {
      const v = parseFloat(this.sensitivity.value);
      this.sensitivityValue.textContent = v.toFixed(2);
      this.actions.onSensitivity(v);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.controlsPanel.hidden) {
        e.stopPropagation();
        this.closeControls();
        this.btnControls.focus();
      }
    }, true);
  }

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

  blurActive(): void {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') active.blur();
  }

  // ------------------------------------------------------------ loading
  setLoading(progress: number, label?: string): void {
    const p = Math.max(0, Math.min(1, progress));
    const pct = Math.round(p * 100);
    this.loadingFill.style.width = `${pct}%`;
    this.loadingPercent.textContent = `${pct}%`;
    if (label) this.loadingLabel.textContent = label;
    const tips = [
      'Suggerimento: colpisci il nucleo luminoso per infliggere danni critici.',
      'Suggerimento: lo Scatto ti rende invulnerabile per un istante. Usalo bene.',
      'Suggerimento: il BREACHER si ricarica col tempo. Sfoggalo a distanza ravvicinata.',
      'Suggerimento: ogni eliminazione ravvicinata aumenta il moltiplicatore COMBO.',
      'Suggerimento: i COLOSSI annunciano lo schianto con un cerchio infuocato.',
    ];
    this.loadingTip.textContent = tips[Math.floor(Math.random() * tips.length)];
  }

  finishLoading(): void {
    this.loading.classList.add('is-fading');
    window.setTimeout(() => { this.loading.hidden = true; }, 620);
  }

  // ------------------------------------------------------------ screens
  syncSettings(settings: Settings): void {
    const q = QUALITY_LABEL[settings.quality];
    for (const id of ['btn-quality', 'btn-quality-pause']) {
      const el = $(id);
      el.innerHTML = `QUALITÀ <b>${q}</b>`;
    }
    const audio = settings.muted ? 'OFF' : 'ON';
    $('btn-audio').innerHTML = `AUDIO <b>${audio}</b>`;
    $('btn-audio-pause').innerHTML = `AUDIO <b>${audio}</b>`;
    document.body.classList.toggle('is-muted', settings.muted);
    this.sensitivity.value = String(settings.sensitivity);
    this.sensitivityValue.textContent = settings.sensitivity.toFixed(2);
  }

  syncRecords(records: Records): void {
    $('menu-highscore').textContent = formatScore(records.highScore);
    $('menu-bestwave').textContent = records.bestWave > 0 ? String(records.bestWave).padStart(2, '0') : '—';
    $('menu-totalkills').textContent = formatScore(records.totalKills);
  }

  private hideOverlays(): void {
    this.pause.hidden = true;
    this.gameover.hidden = true;
    this.controlsPanel.hidden = true;
    this.btnControls.setAttribute('aria-expanded', 'false');
  }

  showMenu(): void {
    this.hideOverlays();
    this.hud.hidden = true;
    this.touchControls.hidden = true;
    this.menu.hidden = false;
    this.app.dataset.mode = 'menu';
    document.body.classList.remove('is-playing');
    this.blurActive();
    this.setGameplayFx(0, false, false);
  }

  showGameplay(): void {
    this.hideOverlays();
    this.menu.hidden = true;
    this.hud.hidden = false;
    this.touchControls.hidden = !this.touch;
    this.app.dataset.mode = 'playing';
    document.body.classList.add('is-playing');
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
    this.bossBar.hidden = true;
  }

  showPause(): void {
    this.pause.hidden = false;
    this.app.dataset.mode = 'paused';
    document.body.classList.remove('is-playing');
    window.setTimeout(() => $('btn-resume').focus({ preventScroll: true }), 30);
  }

  hidePause(): void {
    this.pause.hidden = true;
    this.blurActive();
  }

  showGameOver(data: GameOverData): void {
    this.pause.hidden = true;
    this.hud.hidden = true;
    this.touchControls.hidden = true;
    this.gameover.hidden = false;
    this.app.dataset.mode = 'gameover';
    document.body.classList.remove('is-playing');
    $('go-score').textContent = formatScore(data.score);
    $('go-wave').textContent = String(data.wave).padStart(2, '0');
    $('go-kills').textContent = formatScore(data.kills);
    $('go-crits').textContent = formatScore(data.crits);
    $('go-combo').textContent = `x${data.maxCombo}`;
    $('gameover-sub').textContent = data.subtitle;
    $('go-record').hidden = !data.isRecord;
    window.setTimeout(() => $('btn-retry').focus({ preventScroll: true }), 40);
  }

  clearWaveBanner(): void {
    window.clearTimeout(this.waveBannerTimer);
    window.clearTimeout(this.waveBannerOutTimer);
    this.waveBanner.hidden = true;
    this.waveBanner.classList.remove('is-out');
    this.cache.bannerKey = '';
  }

  // ------------------------------------------------------------ HUD
  setWave(wave: number, remaining: number, total: number, isBoss: boolean): void {
    const defeat = total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 1;
    const key = `${wave}|${remaining}|${total}|${isBoss ? 1 : 0}`;
    if (key === this.cache.waveKey) return;
    this.cache.waveKey = key;
    this.hudWaveNum.textContent = `${String(wave).padStart(2, '0')}${isBoss ? ' α' : ''}`;
    this.hudWaveLeft.textContent = String(Math.max(0, remaining));
    this.hudWaveFill.style.transform = `scaleX(${defeat})`;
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
      this.hudWeapon.classList.toggle('weapon-scatter', state.id === 'scatter');
      this.hudWeapon.classList.toggle('weapon-pulse', state.id === 'pulse');
      this.hudWeapon.classList.toggle('is-reloading', state.reloading);
      this.hudWeapon.classList.toggle('is-empty', state.empty && !state.reloading);
      this.hudWeaponName.textContent = state.id === 'pulse' ? 'VX-9 PULSE' : 'BR-6 BREACHER';
      this.hudAmmo.textContent = String(state.ammo);
      this.hudAmmoMax.textContent = String(state.magazine);
      this.hudWeaponStatus.textContent = state.status;
      this.hudWeapon.style.setProperty('--w-accent', state.accent);
      this.hud.style.setProperty('--ch-color', state.accent);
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

  setCrosshair(aiming: boolean, firing: boolean, hidden: boolean): void {
    const key = `${aiming}|${firing}|${hidden}`;
    if (key === this.cache.crosshairKey) return;
    this.cache.crosshairKey = key;
    this.hudCrosshair.classList.toggle('is-aiming', aiming);
    this.hudCrosshair.classList.toggle('is-firing', firing);
    this.hudCrosshair.classList.toggle('is-hidden', hidden);
  }

  hitMarker(kind: 'hit' | 'crit' | 'kill'): void {
    const el = this.hitmarker;
    el.classList.remove('is-hit', 'is-crit', 'is-kill');
    void el.offsetWidth;
    el.classList.add(kind === 'kill' ? 'is-kill' : kind === 'crit' ? 'is-crit' : 'is-hit');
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

  // ------------------------------------------------------------ fx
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
}
