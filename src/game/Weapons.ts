import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER } from './config';
import type { WeaponConfig, WeaponId } from './config';
import type { LoadedAssets } from './assets';
import { clamp, damp } from './math';
import type { WeaponHudState } from './UI';

export interface WeaponCallbacks {
  onFireShot: (cfg: WeaponConfig, dirs: THREE.Vector3[], muzzle: THREE.Vector3) => void;
  onWeaponChanged: (id: WeaponId) => void;
  onReloadStart: (cfg: WeaponConfig) => void;
  onEmptyClick: () => void;
  onSwitchSound: () => void;
  onShellRecharged: () => void;
}

interface WeaponView {
  id: WeaponId;
  cfg: WeaponConfig;
  root: THREE.Group;
  model: THREE.Group;
  muzzle: THREE.Object3D | null;
  bolt: THREE.Object3D | null;
  hipPos: THREE.Vector3;
  aimPos: THREE.Vector3;
  hipRot: THREE.Euler;
  aimRot: THREE.Euler;
  hipScale: number;
  aimScale: number;
}

interface Runtime {
  ammo: number;
  reloading: boolean;
  reloadTimer: number;
  reloadTotal: number;
  rechargeTimer: number;
  cooldown: number;
  bloom: number;
}

interface SwitchState {
  from: WeaponId;
  to: WeaponId;
  t: number;
  dur: number;
  swapped: boolean;
}

export interface WeaponUpdateParams {
  firing: boolean;
  aiming: boolean;
  canFire: boolean;
  lookDX: number;
  lookDY: number;
  moveSpeedRatio: number;
  time: number;
}

interface ViewPose {
  hip: [number, number, number];
  aim: [number, number, number];
  rotHip: [number, number, number];
  rotAim: [number, number, number];
  scaleHip: number;
  scaleAim: number;
}

const VIEW_POSES: Record<WeaponId, ViewPose> = {
  assault: {
    hip: [0.245, -0.238, -0.475],
    aim: [0.088, -0.178, -0.43],
    rotHip: [0.012, 0.055, -0.022],
    rotAim: [0.0, 0.018, 0.0],
    scaleHip: 0.7,
    scaleAim: 0.66,
  },
  shotgun: {
    hip: [0.262, -0.252, -0.47],
    aim: [0.105, -0.192, -0.435],
    rotHip: [0.018, 0.058, -0.02],
    rotAim: [0.004, 0.022, 0.0],
    scaleHip: 0.655,
    scaleAim: 0.62,
  },
  sniper: {
    hip: [0.25, -0.235, -0.51],
    aim: [0.075, -0.182, -0.46],
    rotHip: [0.012, 0.045, -0.02],
    rotAim: [0.0, 0.012, 0.0],
    scaleHip: 0.62,
    scaleAim: 0.54,
  },
};

const WEAPON_ACCENT: Record<WeaponId, string> = {
  assault: '#6fe9ff',
  shotgun: '#ffd38a',
  sniper: '#ffe6b0',
};

const SWAP_DURATION = 0.24;

export class Weapons {
  private readonly views: Record<WeaponId, WeaponView>;
  private readonly runtimes: Record<WeaponId, Runtime>;
  currentId: WeaponId = 'assault';
  private switching: SwitchState | null = null;
  private autoSwitchTimer = 0;
  private dryLatch = false;

  // animation state
  private aimBlend = 0;
  private recoilZ = 0;
  private recoilRot = 0;
  private recoilYaw = 0;
  private recoilRoll = 0;
  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;
  private boltKick = 0;

  private readonly localDir = new THREE.Vector3();
  private readonly worldDir = new THREE.Vector3();
  private readonly tmpMuzzle = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    assets: LoadedAssets,
    private readonly cb: WeaponCallbacks,
  ) {
    const make = (id: WeaponId): WeaponView => {
      const cfg = WEAPONS[id];
      const model = assets.weapons[id];
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          m.depthTest = true;
          m.depthWrite = true;
        }
      });
      const root = new THREE.Group();
      root.add(model);
      root.visible = false;
      camera.add(root);
      const pose = VIEW_POSES[id];
      const muzzle = model.getObjectByName('Muzzle') ?? null;
      const bolt = id === 'sniper' ? (model.getObjectByName('BoltHandle') ?? null) : null;
      return {
        id, cfg, root, model, muzzle, bolt,
        hipPos: new THREE.Vector3(...pose.hip),
        aimPos: new THREE.Vector3(...pose.aim),
        hipRot: new THREE.Euler(...pose.rotHip),
        aimRot: new THREE.Euler(...pose.rotAim),
        hipScale: pose.scaleHip,
        aimScale: pose.scaleAim,
      };
    };
    this.views = { assault: make('assault'), shotgun: make('shotgun'), sniper: make('sniper') };
    this.runtimes = {
      assault: { ammo: WEAPONS.assault.magazine, reloading: false, reloadTimer: 0, reloadTotal: 1, rechargeTimer: 0, cooldown: 0, bloom: 0 },
      shotgun: { ammo: WEAPONS.shotgun.magazine, reloading: false, reloadTimer: 0, reloadTotal: 1, rechargeTimer: 0, cooldown: 0, bloom: 0 },
      sniper: { ammo: WEAPONS.sniper.magazine, reloading: false, reloadTimer: 0, reloadTotal: 1, rechargeTimer: 0, cooldown: 0, bloom: 0 },
    };
    this.applyView(this.views.assault, 0.45);
    this.views.assault.root.visible = true;
  }

  reset(): void {
    this.currentId = 'assault';
    this.switching = null;
    this.autoSwitchTimer = 0;
    this.dryLatch = false;
    for (const id of WEAPON_ORDER) {
      const rt = this.runtimes[id];
      rt.ammo = WEAPONS[id].magazine;
      rt.reloading = false;
      rt.reloadTimer = 0;
      rt.reloadTotal = 1;
      rt.rechargeTimer = 0;
      rt.cooldown = 0;
      rt.bloom = 0;
    }
    this.aimBlend = 0;
    this.recoilZ = 0; this.recoilRot = 0; this.recoilYaw = 0; this.recoilRoll = 0;
    this.swayX = 0; this.swayY = 0; this.bobPhase = 0; this.boltKick = 0;
    this.views.assault.root.visible = true;
    this.views.shotgun.root.visible = false;
    this.views.sniper.root.visible = false;
    this.applyView(this.views.assault, 0.5);
  }

  refillAll(): void {
    for (const id of WEAPON_ORDER) {
      const rt = this.runtimes[id];
      rt.ammo = WEAPONS[id].magazine;
      rt.reloading = false;
      rt.reloadTimer = 0;
      rt.rechargeTimer = 0;
    }
    this.autoSwitchTimer = 0;
  }

  /** Called on arena wave clear: tops up the regenerating shotgun. */
  refillShotgun(): void {
    const rt = this.runtimes.shotgun;
    rt.ammo = WEAPONS.shotgun.magazine;
    rt.rechargeTimer = 0;
  }

  get currentConfig(): WeaponConfig {
    return WEAPONS[this.currentId];
  }

  get currentMuzzleWorld(): THREE.Vector3 {
    const view = this.views[this.currentId];
    if (view.muzzle) {
      view.muzzle.getWorldPosition(this.tmpMuzzle);
      return this.tmpMuzzle.clone();
    }
    return new THREE.Vector3(0.24, -0.18, -0.9).applyMatrix4(this.camera.matrixWorld);
  }

  /** 0 = not scoped, 1 = fully scoped (sniper while holding aim). */
  get scopeBlend(): number {
    return this.currentId === 'sniper' ? this.aimBlend : 0;
  }

  get isSwitching(): boolean {
    return !!this.switching;
  }

  switchTo(target: WeaponId | 'cycle'): boolean {
    if (this.switching) return false;
    let to: WeaponId;
    if (target === 'cycle') {
      const idx = WEAPON_ORDER.indexOf(this.currentId);
      to = WEAPON_ORDER[(idx + 1) % WEAPON_ORDER.length];
    } else {
      to = target;
    }
    if (to === this.currentId) return false;
    const rt = this.runtimes[this.currentId];
    rt.reloading = false;
    rt.reloadTimer = 0;
    this.autoSwitchTimer = 0;
    this.switching = { from: this.currentId, to, t: 0, dur: SWAP_DURATION, swapped: false };
    this.cb.onSwitchSound();
    return true;
  }

  startReload(): boolean {
    if (this.switching) return false;
    const rt = this.runtimes[this.currentId];
    const cfg = this.currentConfig;
    if (cfg.reloadTime <= 0) return false;
    if (rt.reloading || rt.ammo >= cfg.magazine) return false;
    rt.reloading = true;
    rt.reloadTimer = cfg.reloadTime;
    rt.reloadTotal = cfg.reloadTime;
    this.cb.onReloadStart(cfg);
    return true;
  }

  private fire(view: WeaponView): void {
    const cfg = view.cfg;
    const rt = this.runtimes[cfg.id];
    if (rt.ammo <= 0) {
      if (!rt.reloading) {
        if (!this.dryLatch) {
          this.dryLatch = true;
          this.cb.onEmptyClick();
        }
        if (cfg.id === 'shotgun') this.autoSwitchTimer = 0.22;
      }
      return;
    }
    rt.ammo--;
    const aiming = this.aimBlend > 0.55;
    const spread = (aiming ? cfg.spreadAim : cfg.spreadHip) + rt.bloom;
    rt.bloom = Math.min(cfg.maxBloom, rt.bloom + cfg.spreadBloom);
    rt.cooldown = cfg.fireInterval;
    if (cfg.id === 'shotgun') rt.rechargeTimer = 0;

    // Pellet / bullet directions
    const dirs: THREE.Vector3[] = [];
    const camQuat = this.camera.quaternion;
    for (let i = 0; i < cfg.pellets; i++) {
      if (cfg.pellets === 1) {
        if (spread > 0.00001) {
          const ang = Math.random() * Math.PI * 2;
          const r = spread * Math.sqrt(Math.random());
          this.localDir.set(Math.cos(ang) * r, Math.sin(ang) * r, -1).normalize();
        } else {
          this.localDir.set(0, 0, -1);
        }
      } else {
        const ang = Math.random() * Math.PI * 2;
        const rad = spread * Math.sqrt(Math.random());
        const r = i === 0 ? rad * 0.3 : rad;
        this.localDir.set(Math.cos(ang) * r, Math.sin(ang) * r, -1).normalize();
      }
      this.worldDir.copy(this.localDir).applyQuaternion(camQuat).normalize();
      dirs.push(this.worldDir.clone());
    }
    const muzzle = this.currentMuzzleWorld;

    // viewmodel kick + sniper bolt animation start
    this.recoilZ += cfg.kickBack;
    this.recoilRot += cfg.kickRot;
    this.recoilYaw += (Math.random() - 0.5) * cfg.recoilYaw * 4.5;
    this.recoilRoll += (Math.random() - 0.5) * cfg.kickRot * 1.4;
    if (cfg.id === 'sniper') this.boltKick = 1;
    this.cb.onFireShot(cfg, dirs, muzzle);

    if (rt.ammo === 0) {
      if (cfg.reloadTime > 0) this.startReload();
      else this.autoSwitchTimer = 0.26;
    }
  }

  update(dt: number, p: WeaponUpdateParams): void {
    // Shotgun shells regenerate over time, even while holstered.
    const srt = this.runtimes.shotgun;
    if (srt.ammo < WEAPONS.shotgun.magazine) {
      srt.rechargeTimer += dt;
      if (srt.rechargeTimer >= WEAPONS.shotgun.rechargeInterval) {
        srt.rechargeTimer -= WEAPONS.shotgun.rechargeInterval;
        srt.ammo = Math.min(WEAPONS.shotgun.magazine, srt.ammo + 1);
        this.cb.onShellRecharged();
      }
    } else {
      srt.rechargeTimer = 0;
    }

    // Weapon switch
    let swapLower = 0;
    if (this.switching) {
      const sw = this.switching;
      sw.t += dt;
      const phase = clamp(sw.t / sw.dur, 0, 1);
      swapLower = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
      if (!sw.swapped && phase >= 0.45) {
        sw.swapped = true;
        this.views[sw.from].root.visible = false;
        this.views[sw.to].root.visible = true;
        this.currentId = sw.to;
        this.cb.onWeaponChanged(sw.to);
        this.aimBlend = 0;
        this.boltKick = 0;
      }
      if (phase >= 1) {
        this.switching = null;
        swapLower = 0;
      }
    }

    // Auto-switch to assault when the regenerating shotgun runs dry.
    if (this.autoSwitchTimer > 0 && !this.switching) {
      this.autoSwitchTimer -= dt;
      if (this.autoSwitchTimer <= 0) this.switchTo('assault');
    }

    const view = this.views[this.currentId];
    const rt = this.runtimes[this.currentId];
    const cfg = view.cfg;

    // cooldown + bloom decay
    rt.cooldown = Math.max(0, rt.cooldown - dt);
    if (rt.bloom > 0) rt.bloom = Math.max(0, rt.bloom - dt * (p.firing ? 2.0 : 7.0));

    // Reload (assault & sniper)
    if (rt.reloading) {
      rt.reloadTimer -= dt;
      if (rt.reloadTimer <= 0) {
        rt.reloading = false;
        rt.ammo = cfg.magazine;
        rt.reloadTimer = 0;
        rt.bloom = 0;
      }
    }

    // Always top up an equipped empty weapon that still has a magazine to reload.
    if (cfg.reloadTime > 0 && rt.ammo === 0 && !rt.reloading && !this.switching) {
      this.startReload();
    }

    const switchingBlock = !!this.switching;
    const canShoot = p.canFire && !switchingBlock && !rt.reloading;
    if (canShoot && p.firing && rt.cooldown <= 0) {
      this.fire(view);
    }
    if (!p.firing) this.dryLatch = false;

    // Sniper bolt cycle
    if (this.boltKick > 0) {
      this.boltKick = Math.max(0, this.boltKick - dt / 0.85);
      const bv = this.views.sniper;
      if (bv.bolt) {
        const travel = Math.sin((1 - this.boltKick) * Math.PI);
        bv.bolt.position.set(travel * 0.018, 0, travel * 0.095);
        bv.bolt.rotation.z = travel * 0.45;
      }
    }

    // ---- viewmodel pose & animation
    this.aimBlend = damp(this.aimBlend, p.aiming && !switchingBlock ? 1 : 0, p.aiming ? 15 : 18, dt);
    const a = this.aimBlend;
    const sniperScoped = this.currentId === 'sniper' && a > 0.62;
    for (const id of WEAPON_ORDER) {
      this.views[id].root.visible = id === this.currentId && !sniperScoped && (this.switching ? true : true);
    }

    const speedBob = clamp(p.moveSpeedRatio, 0, 1.25);
    this.bobPhase += dt * (6.2 + speedBob * 4.2) * (speedBob > 0.05 ? 1 : 0);
    const idleScale = 1 - a * 0.45;
    const idle = Math.sin(p.time * 1.6) * 0.003 + Math.sin(p.time * 2.3 + 1.0) * 0.0018;
    const swayScale = (this.currentId === 'sniper' ? 0.55 : 1) * (1 - a * 0.35);
    const targetSwayX = clamp(-p.lookDX * 0.9, -0.035, 0.035) * swayScale;
    const targetSwayY = clamp(p.lookDY * 0.9, -0.03, 0.03) * swayScale;
    this.swayX = damp(this.swayX, targetSwayX, 9, dt);
    this.swayY = damp(this.swayY, targetSwayY, 9, dt);

    this.recoilZ = damp(this.recoilZ, 0, 14, dt);
    this.recoilRot = damp(this.recoilRot, 0, 13, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 11, dt);
    this.recoilRoll = damp(this.recoilRoll, 0, 11, dt);

    const root = view.root;
    const basePos = view.hipPos.clone().lerp(view.aimPos, a);
    const bobX = Math.sin(this.bobPhase) * 0.012 * speedBob * (1 - a * 0.7);
    const bobY = (1 - Math.abs(Math.cos(this.bobPhase))) * 0.013 * speedBob * (1 - a * 0.7);
    root.position.set(
      basePos.x + bobX + this.swayX,
      basePos.y - bobY + idle * idleScale + this.swayY,
      basePos.z + this.recoilZ,
    );

    // Reload dip (sin arc over the reload duration).
    const reloadAnim = rt.reloading && cfg.reloadTime > 0
      ? Math.sin(clamp(1 - rt.reloadTimer / Math.max(0.01, rt.reloadTotal), 0, 1) * Math.PI)
      : 0;
    root.position.y -= reloadAnim * 0.13;
    root.position.x += reloadAnim * 0.035;

    // Switch lowering
    root.position.y -= swapLower * 0.3;
    root.position.x += swapLower * 0.08;
    root.position.z += swapLower * 0.1;

    root.rotation.set(
      view.hipRot.x + (view.aimRot.x - view.hipRot.x) * a + this.swayY * 1.4 + this.recoilRot * 0.9 - swapLower * 0.5 + reloadAnim * 0.28,
      view.hipRot.y + (view.aimRot.y - view.hipRot.y) * a + this.swayX * 1.8 - this.recoilYaw,
      view.hipRot.z + (view.aimRot.z - view.hipRot.z) * a + this.recoilRoll + swapLower * 0.35 + Math.sin(this.bobPhase) * 0.008 * speedBob,
    );
    const sc = view.hipScale + (view.aimScale - view.hipScale) * a;
    root.scale.setScalar(sc);
    root.position.z += this.recoilRot * 0.45;
  }

  private applyView(view: WeaponView, a: number): void {
    view.root.position.copy(view.hipPos).lerp(view.aimPos, a);
    view.root.rotation.set(
      view.hipRot.x + (view.aimRot.x - view.hipRot.x) * a,
      view.hipRot.y + (view.aimRot.y - view.hipRot.y) * a,
      view.hipRot.z + (view.aimRot.z - view.hipRot.z) * a,
    );
    view.root.scale.setScalar(view.hipScale + (view.aimScale - view.hipScale) * a);
  }

  setVisible(visible: boolean): void {
    for (const id of WEAPON_ORDER) {
      this.views[id].root.visible = visible && id === this.currentId;
    }
  }

  getHudState(): WeaponHudState {
    const id = this.currentId;
    const view = this.views[id];
    const rt = this.runtimes[id];
    const cfg = view.cfg;
    const nextId = WEAPON_ORDER[(WEAPON_ORDER.indexOf(id) + 1) % WEAPON_ORDER.length];
    let status = 'PRONTO';
    let reloading = false;
    let reloadRatio = 0;
    if (cfg.reloadTime > 0) {
      if (rt.reloading) {
        reloading = true;
        reloadRatio = 1 - rt.reloadTimer / Math.max(0.01, rt.reloadTotal);
        status = 'RICARICA';
      } else if (this.switching) {
        status = 'CAMBIO ARMA';
      } else if (rt.ammo === 0) {
        status = 'VUOTO';
      }
    } else {
      if (this.switching) status = 'CAMBIO ARMA';
      else if (rt.ammo === 0) status = 'ESAURITA';
      else if (rt.ammo < cfg.magazine) {
        const remain = Math.max(0, cfg.rechargeInterval - rt.rechargeTimer);
        status = `RIGENERA · ${remain.toFixed(1)}s`;
      }
    }
    return {
      id,
      name: cfg.name,
      ammo: rt.ammo,
      magazine: cfg.magazine,
      reloading,
      reloadRatio,
      empty: rt.ammo === 0,
      status,
      otherLabel: WEAPONS[nextId].short,
      accent: WEAPON_ACCENT[id],
    };
  }
}
