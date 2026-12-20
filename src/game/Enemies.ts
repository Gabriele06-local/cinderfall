import * as THREE from 'three';
import { COLORS, ENEMIES } from './config';
import type { EnemyConfig, EnemyKind } from './config';
import type { LoadedAssets } from './assets';
import type { Effects } from './Effects';
import {
  clamp, damp, dampAngle, raySphere,
} from './math';
import type { Player } from './Player';
import { ArenaCollision, enemyCollisionRadius } from './collision';
import type { CollisionWorld } from './collision';
import {
  computeFlowField, flowNextCell, hasGridLineOfSight,
} from './level/nav';
import type { FlowField } from './level/nav';
import { cellToWorldX, cellToWorldZ, worldToCellX, worldToCellY } from './level/types';
import type { LevelPlan } from './level/types';

export interface EnemySpawnOpts {
  hpMult: number;
  speedMult: number;
  damageMult: number;
  boss: boolean;
}

export interface EnemyManagerCallbacks {
  onSpawn: (kind: EnemyKind, x: number, z: number, boss: boolean) => void;
  onWardenCharge: (x: number, z: number) => void;
  onWardenShoot: (origin: THREE.Vector3, target: THREE.Vector3, speed: number, damage: number, x: number, z: number) => void;
  onColossusCharge: (x: number, z: number) => void;
  onColossusSlam: (x: number, z: number, radius: number) => void;
}

export interface RayHit {
  t: number;
  crit: boolean;
}

interface MatState {
  mat: THREE.MeshStandardMaterial;
  emissive: THREE.Color;
  intensity: number;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _hitPos = { x: 0, z: 0 };

function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

export class Enemy {
  readonly kind: EnemyKind;
  readonly cfg: EnemyConfig;
  readonly root = new THREE.Group();
  readonly scale: number;
  readonly boss: boolean;
  readonly radius: number;
  readonly slamRadius: number;
  readonly hpMult: number;
  readonly speedMult: number;
  readonly damageMult: number;
  hp: number;
  maxHp: number;
  alive = true;
  state: 'spawning' | 'active' = 'spawning';
  x: number;
  z: number;
  yaw = 0;
  vx = 0;
  vz = 0;
  pushX = 0;
  pushZ = 0;
  flash = 0;
  time = 0;
  phase: number;
  spawnTimer = 0.85;
  spawnTotal = 0.85;
  get active(): boolean {
    return this.alive && this.state === 'active';
  }

  private readonly matStates: MatState[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private flashApplied = false;
  private flashValue = 0;

  // stalker
  private legs: THREE.Object3D[] = [];
  private legPhase = 0;
  private lungeTimer = 0;
  private lungeCooldown = 0;
  private lungeDirX = 0;
  private lungeDirZ = 0;
  private lungeHit = false;
  private attackCooldown = 0;

  // warden
  private ring: THREE.Object3D | null = null;
  private chargeOrb: THREE.Group | null = null;
  private chargeOrbMat: THREE.MeshBasicMaterial | null = null;
  private chargeTimer = 0;
  private charging = false;
  private fireCooldown = 1.4;
  private strafeDir = 1;
  private strafeSwitch = 2;

  // colossus
  private armL: THREE.Object3D | null = null;
  private armR: THREE.Object3D | null = null;
  private slamPhase: 'none' | 'windup' | 'recover' = 'none';
  private slamTimer = 0;
  private slamCooldown = 1.2;
  private armPose = 0;
  private walkPhase = 0;
  private slamHitApplied = false;
  private telegraph: THREE.Mesh | null = null;
  private telegraphFill: THREE.Mesh | null = null;
  private telegraphMat: THREE.MeshBasicMaterial | null = null;
  private telegraphFillMat: THREE.MeshBasicMaterial | null = null;

  constructor(
    kind: EnemyKind,
    x: number,
    z: number,
    opts: EnemySpawnOpts,
    assets: LoadedAssets,
    private readonly effects: Effects,
    glowTex: THREE.Texture,
  ) {
    this.kind = kind;
    this.cfg = ENEMIES[kind];
    this.boss = opts.boss;
    this.scale = this.boss ? 1.17 : 1;
    this.hpMult = opts.hpMult * (this.boss ? 1.35 : 1);
    this.speedMult = opts.speedMult * (this.boss ? 1.04 : 1);
    this.damageMult = opts.damageMult * (this.boss ? 1.2 : 1);
    this.maxHp = Math.round(this.cfg.hp * this.hpMult);
    this.hp = this.maxHp;
    this.radius = this.cfg.radius * this.scale;
    this.slamRadius = 4.35 * (this.boss ? 1.08 : 1);
    this.x = x;
    this.z = z;
    this.phase = Math.random() * 6.283;
    this.spawnTimer = this.spawnTotal = 0.88;

    const cloned = assets.enemies[kind].clone(true);
    const matMap = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    cloned.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const dstMats = srcMats.map((src) => {
        let m = matMap.get(src);
        if (!m) {
          m = (src as THREE.MeshStandardMaterial).clone();
          matMap.set(src, m);
          this.ownedMats.push(m);
          if (m.isMeshStandardMaterial) {
            this.matStates.push({ mat: m, emissive: m.emissive.clone(), intensity: m.emissiveIntensity });
          }
        }
        return m;
      });
      mesh.material = Array.isArray(mesh.material) ? dstMats : dstMats[0];
    });
    this.root.add(cloned);
    this.root.scale.setScalar(0.05);
    this.root.position.set(x, 0, z);
    this.root.rotation.y = 0;

    if (kind === 'stalker') {
      for (const name of ['Leg_FL', 'Leg_FR', 'Leg_BL', 'Leg_BR']) {
        const leg = cloned.getObjectByName(name);
        if (leg) this.legs.push(leg);
      }
    } else if (kind === 'warden') {
      this.ring = cloned.getObjectByName('Warden_Ring') ?? null;
      // charge orb group
      const g = new THREE.Group();
      g.position.set(0, this.cfg.coreY, this.cfg.coreZ + 0.18);
      g.visible = false;
      const cm = new THREE.MeshBasicMaterial({ color: 0xffc46a, fog: false });
      cm.color.setRGB(2.8, 1.15, 0.35);
      this.chargeOrbMat = cm;
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), cm);
      g.add(core);
      const sm = new THREE.SpriteMaterial({
        map: glowTex, color: 0xff7a28, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const sprite = new THREE.Sprite(sm);
      sprite.scale.setScalar(1.25);
      g.add(sprite);
      this.chargeOrb = g;
      this.root.add(g);
      this.fireCooldown = 1.2 + Math.random() * 1.1;
      this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    } else if (kind === 'colossus') {
      this.armL = cloned.getObjectByName('Arm_L') ?? null;
      this.armR = cloned.getObjectByName('Arm_R') ?? null;
      this.slamCooldown = 0.8 + Math.random() * 0.6;
      // ground telegraph
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff5a22, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      ringMat.color.setRGB(2.4, 0.62, 0.16);
      this.telegraphMat = ringMat;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 56), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      ring.renderOrder = 5;
      this.telegraph = ring;
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0xff4a18, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      fillMat.color.setRGB(1.6, 0.33, 0.08);
      this.telegraphFillMat = fillMat;
      const fill = new THREE.Mesh(new THREE.CircleGeometry(1.0, 48), fillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.visible = false;
      fill.renderOrder = 4;
      this.telegraphFill = fill;
      this.root.add(fill, ring);
    }
  }

  // ------------------------------------------------------------ hit volumes
  getBodyCenter(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.x, this.root.position.y + this.cfg.bodyY * this.scale, this.z);
  }

  getCoreCenter(out: THREE.Vector3): THREE.Vector3 {
    const s = this.scale;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return out.set(
      this.x + sin * this.cfg.coreZ * s,
      this.root.position.y + this.cfg.coreY * s,
      this.z + cos * this.cfg.coreZ * s,
    );
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): RayHit | null {
    if (!this.active) return null;
    const cfg = this.cfg;
    const s = this.scale;
    const coreX = this.x + Math.sin(this.yaw) * cfg.coreZ * s;
    const coreY = this.root.position.y + cfg.coreY * s;
    const coreZ = this.z + Math.cos(this.yaw) * cfg.coreZ * s;
    const coreT = raySphere(ox, oy, oz, dx, dy, dz, coreX, coreY, coreZ, cfg.coreRadius * s);

    let bodyT = raySphere(ox, oy, oz, dx, dy, dz, this.x, this.root.position.y + cfg.bodyY * s, this.z, cfg.bodyRadius * s);
    if (this.kind === 'colossus') {
      const lowT = raySphere(ox, oy, oz, dx, dy, dz, this.x, this.root.position.y + 0.72 * s, this.z, 1.14 * s);
      if (lowT !== null && (bodyT === null || lowT < bodyT)) bodyT = lowT;
    }
    if (bodyT === null && coreT === null) return null;
    if (bodyT === null) {
      return { t: coreT as number, crit: true };
    }
    return { t: bodyT, crit: coreT !== null && coreT <= bodyT + 2.4 * s };
  }

  takeDamage(amount: number, crit: boolean, dirX: number, dirZ: number, hitX: number, hitY: number, hitZ: number): { killed: boolean; dealt: number } {
    if (!this.alive || this.state !== 'active') return { killed: false, dealt: 0 };
    const dealt = Math.min(this.hp, amount);
    this.hp -= amount;
    this.flash = 1;
    const kb = this.kind === 'colossus' ? (this.boss ? 0.05 : 0.11) : this.kind === 'warden' ? 0.32 : 0.55;
    this.pushX += dirX * kb;
    this.pushZ += dirZ * kb;
    this.effects.impact(_v.set(hitX, hitY, hitZ), _v2.set(-dirX, 0.25, -dirZ).normalize(), crit ? 'cyan' : 'ember', crit ? 8 : 5, 0.95, false);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.setTelegraphVisible(false);
      return { killed: true, dealt };
    }
    return { killed: false, dealt };
  }

  /** World position used for death explosions / score popups. */
  getCenter(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.x, 0.95 + this.cfg.bodyY * 0.5 * this.scale, this.z);
  }

  // ------------------------------------------------------------ update
  update(dt: number, player: Player, cb: EnemyManagerCallbacks, combatEnabled: boolean, collision: CollisionWorld, steer: SteerInfo): void {
    this.time += dt;
    if (!this.alive) return;

    const dx = player.x - this.x;
    const dz = player.z - this.z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const nx = dx / dist;
    const nz = dz / dist;
    const facingX = steer.los || dist < 4.6 ? nx : steer.sx;
    const facingZ = steer.los || dist < 4.6 ? nz : steer.sz;
    const targetYaw = Math.atan2(facingX, facingZ);

    if (this.state === 'spawning') {
      this.spawnTimer -= dt;
      const t = clamp(1 - this.spawnTimer / this.spawnTotal, 0, 1);
      const sc = this.scale * Math.max(0.04, easeOutCubic(t)) * (1 + Math.sin(t * Math.PI) * 0.08);
      this.root.scale.setScalar(sc);
      this.yaw = dampAngle(this.yaw, targetYaw, 8, dt);
      this.root.rotation.set(0, this.yaw + (1 - t) * 2.4, 0);
      this.root.position.set(this.x, 0.04 + (1 - t) * 0.45, this.z);
      if (this.spawnTimer <= 0) {
        this.state = 'active';
        this.root.scale.setScalar(this.scale);
        this.yaw = targetYaw;
      }
      this.updateFlash(dt);
      return;
    }

    // hit flash
    this.updateFlash(dt);

    // decay push impulse
    this.pushX = damp(this.pushX, 0, 8, dt);
    this.pushZ = damp(this.pushZ, 0, 8, dt);

    // AI
    if (this.kind === 'stalker') {
      this.updateStalker(dt, player, nx, nz, dist, targetYaw, cb, combatEnabled, steer);
    } else if (this.kind === 'warden') {
      this.updateWarden(dt, player, nx, nz, dist, targetYaw, cb, combatEnabled, steer);
    } else {
      this.updateColossus(dt, player, nx, nz, dist, targetYaw, cb, combatEnabled, steer);
    }

    // integrate horizontal movement + collisions (masonry, covers, arena obstacles)
    _hitPos.x = this.x + this.vx * dt;
    _hitPos.z = this.z + this.vz * dt;
    if (Math.abs(this.pushX) > 0.0001 || Math.abs(this.pushZ) > 0.0001) {
      _hitPos.x += this.pushX * dt * 4.0;
      _hitPos.z += this.pushZ * dt * 4.0;
    }
    collision.resolveEnemy(_hitPos, enemyCollisionRadius(this.kind, this.radius));
    this.x = _hitPos.x;
    this.z = _hitPos.z;

    // visual root
    this.root.position.x = this.x;
    this.root.position.z = this.z;
    this.root.rotation.y = this.yaw;
  }

  private updateFlash(dt: number): void {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 6.5);
      this.flashApplied = true;
      this.flashValue = this.flash;
    } else if (this.flashApplied) {
      this.flashApplied = false;
      this.flashValue = 0;
    } else {
      return;
    }
    const f = this.flashValue;
    for (const st of this.matStates) {
      if (f > 0.001) {
        st.mat.emissive.setRGB(1, 1, 1);
        st.mat.emissiveIntensity = st.intensity * (1 - f * 0.6) + f * 7.0;
      } else {
        st.mat.emissive.copy(st.emissive);
        st.mat.emissiveIntensity = st.intensity;
      }
    }
  }

  // ------------------------------------------------------------ stalker
  private updateStalker(
    dt: number, player: Player, nx: number, nz: number, dist: number, targetYaw: number,
    cb: EnemyManagerCallbacks, combatEnabled: boolean, steer: SteerInfo,
  ): void {
    const cfg = this.cfg;
    const speed = cfg.speed * this.speedMult;
    this.lungeCooldown = Math.max(0, this.lungeCooldown - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.yaw = dampAngle(this.yaw, targetYaw, 9, dt);
    this.root.rotation.x = 0;
    this.root.rotation.z = 0;

    let desiredVx = 0;
    let desiredVz = 0;
    let lungeFactor = 0;

    if (this.lungeTimer > 0) {
      this.lungeTimer -= dt;
      const lungeSpeed = 15.5 * this.speedMult;
      this.vx = this.lungeDirX * lungeSpeed;
      this.vz = this.lungeDirZ * lungeSpeed;
      lungeFactor = 1;
      if (!this.lungeHit && dist < 1.72 && combatEnabled) {
        const hit = player.takeDamage(cfg.damage * this.damageMult, this.x, this.z);
        this.lungeHit = true;
        if (hit) {
          this.effects.impact(_v.set(player.x, player.y + 1.05, player.z), _v2.set(-nx, 0.3, -nz).normalize(), 'ember', 6, 0.8, false);
        }
      }
      if (this.lungeTimer <= 0) {
        this.lungeCooldown = 1.35;
        this.vx *= 0.4;
        this.vz *= 0.4;
      }
    } else {
      if (combatEnabled && dist < 4.15 && steer.los && this.lungeCooldown <= 0) {
        this.lungeTimer = 0.32;
        this.lungeDirX = nx;
        this.lungeDirZ = nz;
        this.lungeHit = false;
        this.lungeCooldown = 1.9;
      } else if (combatEnabled && dist < 1.55 && steer.los && this.attackCooldown <= 0) {
        player.takeDamage(cfg.damage * this.damageMult, this.x, this.z);
        this.attackCooldown = 0.85;
        this.lungeCooldown = Math.max(this.lungeCooldown, 0.65);
      }
      // Follow the navigation steering direction (direct line in the Arena, flow field in generated levels).
      const baseX = steer.sx;
      const baseZ = steer.sz;
      const weave = Math.sin(this.time * 1.9 + this.phase) * (steer.direct ? 0.22 : 0.08);
      const tx = baseX + -baseZ * weave;
      const tz = baseZ + baseX * weave;
      const tl = Math.hypot(tx, tz) || 1;
      const slow = dist < 1.45 && steer.los ? 0.25 : 1;
      desiredVx = (tx / tl) * speed * slow;
      desiredVz = (tz / tl) * speed * slow;
      this.vx = damp(this.vx, desiredVx, 5.5, dt);
      this.vz = damp(this.vz, desiredVz, 5.5, dt);
    }

    // running animation
    const curSpeed = Math.hypot(this.vx, this.vz);
    const speedFactor = clamp(curSpeed / Math.max(1, speed), 0, 1.4);
    this.legPhase += dt * (7.5 + curSpeed * 1.75);
    const amp = this.lungeTimer > 0 ? 0.2 : 0.68 * (0.35 + speedFactor * 0.65);
    if (this.legs.length === 4) {
      // order: FL, FR, BL, BR — diagonal pairs move together
      this.legs[0].rotation.x = Math.sin(this.legPhase) * amp;
      this.legs[3].rotation.x = Math.sin(this.legPhase) * amp;
      this.legs[1].rotation.x = Math.sin(this.legPhase + Math.PI) * amp;
      this.legs[2].rotation.x = Math.sin(this.legPhase + Math.PI) * amp;
    }
    const bob = this.lungeTimer > 0 ? 0.1 + Math.sin(this.time * 26) * 0.025 : Math.abs(Math.sin(this.legPhase)) * 0.055 * (0.4 + speedFactor * 0.6);
    this.root.position.y = bob;
    this.root.rotation.x = lungeFactor * 0.12 + (this.lungeTimer > 0 ? 0 : Math.sin(this.legPhase * 2) * 0.015);
    this.root.rotation.z = Math.sin(this.legPhase) * 0.025;
    void cb;
  }

  // ------------------------------------------------------------ warden
  private updateWarden(
    dt: number, player: Player, nx: number, nz: number, dist: number, targetYaw: number,
    cb: EnemyManagerCallbacks, combatEnabled: boolean, steer: SteerInfo,
  ): void {
    const cfg = this.cfg;
    const speed = cfg.speed * this.speedMult;
    this.yaw = dampAngle(this.yaw, targetYaw, 6.5, dt);

    // strafe direction changes
    this.strafeSwitch -= dt;
    if (this.strafeSwitch <= 0) {
      this.strafeDir = Math.random() > 0.5 ? 1 : -1;
      this.strafeSwitch = 1.8 + Math.random() * 2.2;
    }

    // Positioning: navigate along the flow field when there is no line of sight or the player is far;
    // once in the same room, orbit and keep a comfortable firing distance.
    let tx = 0;
    let tz = 0;
    if (!steer.los || dist > 14.2) {
      const sw = steer.los ? 0.18 : 0.1;
      tx = steer.sx + -steer.sz * this.strafeDir * sw;
      tz = steer.sz + steer.sx * this.strafeDir * sw;
    } else if (dist < 9.0) {
      tx = -nx * 0.82 + -nz * this.strafeDir * 0.58;
      tz = -nz * 0.82 + nx * this.strafeDir * 0.58;
    } else if (dist < 10.2) {
      tx = -nx * 0.35 + -nz * this.strafeDir * 0.7;
      tz = -nz * 0.35 + nx * this.strafeDir * 0.7;
    } else {
      tx = -nz * this.strafeDir * 0.72;
      tz = nx * this.strafeDir * 0.72;
    }
    const tl = Math.hypot(tx, tz) || 1;
    const moveScale = this.charging ? 0.28 : 1;
    const desiredVx = (tx / tl) * speed * moveScale;
    const desiredVz = (tz / tl) * speed * moveScale;
    this.vx = damp(this.vx, desiredVx, 3.2, dt);
    this.vz = damp(this.vz, desiredVz, 3.2, dt);

    // firing cycle (only with a clear shot)
    this.fireCooldown -= dt;
    if (combatEnabled && !this.charging && this.fireCooldown <= 0 && dist < 28 && steer.los) {
      this.charging = true;
      this.chargeTimer = 0.72;
      this.fireCooldown = cfg.fireInterval * (0.86 + Math.random() * 0.3);
      cb.onWardenCharge(this.x, this.z);
    }
    if (this.charging) {
      this.chargeTimer -= dt;
      const progress = clamp(1 - this.chargeTimer / 0.72, 0, 1);
      if (this.chargeOrb) {
        this.chargeOrb.visible = true;
        const sc = 0.3 + progress * 1.25 + Math.sin(this.time * 40) * 0.08 * progress;
        this.chargeOrb.scale.setScalar(sc);
        this.chargeOrb.rotation.y += dt * 8;
      }
      if (this.chargeOrbMat) this.chargeOrbMat.color.setRGB(2.8, 1.0 + progress * 0.8, 0.35 + progress * 0.6);
      if (this.chargeTimer <= 0) {
        this.charging = false;
        if (this.chargeOrb) this.chargeOrb.visible = false;
        if (combatEnabled) {
          const origin = this.getCoreCenter(_v3);
          // launch from just in front of the eye
          origin.x += nx * 0.35;
          origin.z += nz * 0.35;
          const lead = 0.13;
          const target = new THREE.Vector3(
            player.x + player.vx * lead,
            player.y + 1.12,
            player.z + player.vz * lead,
          );
          cb.onWardenShoot(origin, target, 11.6 * Math.min(1.3, this.speedMult), cfg.damage * this.damageMult, this.x, this.z);
          this.effects.impact(origin, _v2.set(nx, 0, nz), 'ember', 6, 0.85, false);
        }
      }
    }

    // hover animation
    const bob = 0.06 + Math.sin(this.time * 2.0 + this.phase) * 0.17;
    this.root.position.y = bob;
    this.root.rotation.x = Math.sin(this.time * 1.7 + this.phase) * 0.035;
    this.root.rotation.z = Math.cos(this.time * 1.4 + this.phase) * 0.04 + (tx / tl) * 0.05;
    if (this.ring) {
      this.ring.rotation.y += dt * (this.charging ? 9.5 : 1.15);
      const pulse = 1 + Math.sin(this.time * 3.0 + this.phase) * 0.035 + (this.charging ? 0.08 : 0);
      this.ring.scale.setScalar(pulse);
    }
  }

  // ------------------------------------------------------------ colossus
  private updateColossus(
    dt: number, player: Player, nx: number, nz: number, dist: number, targetYaw: number,
    cb: EnemyManagerCallbacks, combatEnabled: boolean, steer: SteerInfo,
  ): void {
    const cfg = this.cfg;
    const speed = cfg.speed * this.speedMult;
    this.slamCooldown = Math.max(0, this.slamCooldown - dt);
    this.yaw = dampAngle(this.yaw, targetYaw, this.slamPhase === 'windup' ? 2.8 : 4.6, dt);

    const baseScale = this.scale;
    let targetArm = 0;
    let bodyBob = 0;
    let walkAmp = 0;

    if (this.slamPhase === 'none') {
      if (combatEnabled && dist < 3.95 && steer.los && this.slamCooldown <= 0) {
        this.slamPhase = 'windup';
        this.slamTimer = 0.82;
        this.slamHitApplied = false;
        this.vx *= 0.2;
        this.vz *= 0.2;
        cb.onColossusCharge(this.x, this.z);
      } else {
        if (dist > 3.15 || !steer.los) {
          this.vx = damp(this.vx, steer.sx * speed, 3.2, dt);
          this.vz = damp(this.vz, steer.sz * speed, 3.2, dt);
        } else {
          this.vx = damp(this.vx, 0, 7, dt);
          this.vz = damp(this.vz, 0, 7, dt);
        }
      }
    }

    if (this.slamPhase === 'windup') {
      this.slamTimer -= dt;
      this.vx = damp(this.vx, 0, 10, dt);
      this.vz = damp(this.vz, 0, 10, dt);
      const progress = clamp(1 - this.slamTimer / 0.82, 0, 1);
      const eased = easeOutCubic(progress);
      targetArm = -2.15 * eased;
      this.setTelegraph(progress, true);
      if (this.slamTimer <= 0) {
        this.slamPhase = 'recover';
        this.slamTimer = 0.62;
        this.armPose = 0.48;
        targetArm = 0.48;
        this.setTelegraph(1, false);
        // impact effects + damage
        cb.onColossusSlam(this.x, this.z, this.slamRadius);
        if (combatEnabled && !this.slamHitApplied) {
          this.slamHitApplied = true;
          if (dist <= this.slamRadius + 0.35 && steer.los) {
            const hit = player.takeDamage(cfg.damage * this.damageMult, this.x, this.z);
            if (hit) {
              const kx = dist > 0.01 ? nx : 0;
              const kz = dist > 0.01 ? nz : -1;
              player.knockback(kx, kz, 7.5);
            }
          }
        }
      }
    } else if (this.slamPhase === 'recover') {
      this.slamTimer -= dt;
      this.vx = damp(this.vx, 0, 8, dt);
      this.vz = damp(this.vz, 0, 8, dt);
      targetArm = this.slamTimer > 0.44 ? 0.48 : 0;
      if (this.slamTimer <= 0) {
        this.slamPhase = 'none';
        this.slamCooldown = 1.65 + Math.random() * 0.4;
        this.armPose = 0;
      }
    }

    // clamp telegraph position to the ground while the root bobs
    // (roots scale with the model, ring radius is expressed in world units)

    const curSpeed = Math.hypot(this.vx, this.vz);
    const sf = clamp(curSpeed / Math.max(0.1, speed), 0, 1.2);
    this.walkPhase += dt * (1.9 + curSpeed * 1.55);
    const swing = Math.sin(this.walkPhase) * 0.34 * sf;
    if (this.slamPhase === 'none') {
      targetArm = swing;
      bodyBob = Math.abs(Math.sin(this.walkPhase)) * 0.05 * sf;
      walkAmp = sf;
    }
    this.armPose = damp(this.armPose, targetArm, this.slamPhase === 'windup' ? 9 : 13, dt);
    if (this.armL) this.armL.rotation.x = this.armPose;
    if (this.armR) this.armR.rotation.x = this.armPose + (this.slamPhase === 'none' ? -swing * 0.45 : 0.05);
    if (this.armL) this.armL.rotation.z = 0.03 + (this.slamPhase !== 'none' ? -0.12 : 0);
    if (this.armR) this.armR.rotation.z = -0.03 + (this.slamPhase !== 'none' ? 0.12 : 0);

    this.root.position.y = bodyBob;
    this.root.rotation.x = (this.slamPhase === 'windup' ? -0.07 * clamp(1 - this.slamTimer / 0.82, 0, 1) : this.slamPhase === 'recover' ? 0.09 : 0) + 0.018;
    this.root.rotation.z = Math.sin(this.walkPhase) * 0.03 * walkAmp;
    // Keep telegraph glued to the floor & scaled to world radius
    this.updateTelegraphTransform(baseScale);
  }

  private setTelegraph(progress: number, visible: boolean): void {
    const show = visible && !!this.telegraph;
    if (this.telegraph) this.telegraph.visible = show;
    if (this.telegraphFill) this.telegraphFill.visible = show;
    if (!show) return;
    const pulse = 0.65 + 0.35 * Math.sin(this.time * 18);
    const r = this.slamRadius * (0.35 + 0.65 * progress);
    const baseScale = this.scale;
    const localR = r / baseScale;
    if (this.telegraph) this.telegraph.scale.setScalar(localR);
    if (this.telegraphFill) this.telegraphFill.scale.setScalar(localR);
    if (this.telegraphMat) {
      this.telegraphMat.opacity = (0.45 + 0.45 * progress) * (0.75 + 0.25 * pulse);
    }
    if (this.telegraphFillMat) {
      this.telegraphFillMat.opacity = 0.08 + 0.16 * progress * pulse;
    }
  }

  private updateTelegraphTransform(baseScale: number): void {
    if (!this.telegraph) return;
    const yLocal = (0.085 - this.root.position.y) / baseScale;
    this.telegraph.position.y = yLocal;
    if (this.telegraphFill) this.telegraphFill.position.y = yLocal;
    if (this.telegraph.visible) {
      const progress = this.slamPhase === 'windup' ? clamp(1 - this.slamTimer / 0.82, 0, 1) : 0;
      this.setTelegraph(progress, true);
    }
  }

  private setTelegraphVisible(v: boolean): void {
    if (this.telegraph) this.telegraph.visible = v;
    if (this.telegraphFill) this.telegraphFill.visible = v;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.setTelegraphVisible(false);
    for (const m of this.ownedMats) m.dispose();
    if (this.chargeOrb) {
      this.chargeOrb.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
        const sp = o as THREE.Sprite;
        if (sp.isSprite) sp.material.dispose();
      });
      if (this.chargeOrbMat) this.chargeOrbMat.dispose();
    }
    if (this.telegraph) {
      this.telegraph.geometry.dispose();
      this.telegraphMat?.dispose();
    }
    if (this.telegraphFill) {
      this.telegraphFill.geometry.dispose();
      this.telegraphFillMat?.dispose();
    }
  }
}

export interface SteerInfo {
  /** Steering target position (next nav cell centre or the player). */
  tx: number;
  tz: number;
  /** Unit steering direction toward the target. */
  sx: number;
  sz: number;
  /** True when the target is the player directly. */
  direct: boolean;
  /** Grid line of sight to the player (true in the Arena). */
  los: boolean;
}

export class EnemyManager {
  readonly enemies: Enemy[] = [];
  readonly glowTexture: THREE.Texture;
  time = 0;
  collision: CollisionWorld = new ArenaCollision();
  private levelPlan: LevelPlan | null = null;
  private flow: FlowField | null = null;
  private flowTimer = 0;
  private flowCell = -1;
  private readonly dying: Array<{ enemy: Enemy; t: number; baseScale: number; spin: number }> = [];

  /** Switches AI navigation between the free Arena and a generated level with wall/cover flow fields. */
  setWorld(levelPlan: LevelPlan | null, collision: CollisionWorld): void {
    this.collision = collision;
    this.levelPlan = levelPlan;
    this.flow = null;
    this.flowTimer = 0;
    this.flowCell = -1;
  }

  private updateFlow(player: Player, dt: number): void {
    const plan = this.levelPlan;
    if (!plan) return;
    this.flowTimer -= dt;
    const pcx = worldToCellX(plan, player.x);
    const pcy = worldToCellY(plan, player.z);
    const pc = pcy * plan.width + pcx;
    if (!this.flow || this.flowTimer <= 0 || pc !== this.flowCell) {
      this.flow = computeFlowField(plan, pcx, pcy);
      this.flowCell = pc;
      this.flowTimer = 0.14;
    }
  }

  private steerFor(e: Enemy, player: Player): SteerInfo {
    const plan = this.levelPlan;
    if (!plan) {
      const dx = player.x - e.x; const dz = player.z - e.z;
      const d = Math.hypot(dx, dz) || 1;
      return { tx: player.x, tz: player.z, sx: dx / d, sz: dz / d, direct: true, los: true };
    }
    const los = hasGridLineOfSight(plan, e.x, e.z, player.x, player.z);
    const ex = worldToCellX(plan, e.x);
    const ey = worldToCellY(plan, e.z);
    const px = worldToCellX(plan, player.x);
    const py = worldToCellY(plan, player.z);
    let tx = player.x; let tz = player.z; let direct = ex === px && ey === py;
    if (!direct && this.flow) {
      const next = flowNextCell(plan, this.flow, ex, ey);
      if (next) {
        const adx = Math.abs(next.x - px); const ady = Math.abs(next.y - py);
        if ((next.x === px && next.y === py) || (adx + ady <= 1 && next.dist === 0)) {
          direct = true;
        } else {
          tx = cellToWorldX(plan, next.x);
          tz = cellToWorldZ(plan, next.y);
        }
      } else {
        direct = true;
      }
    } else {
      direct = true;
    }
    const dx = tx - e.x; const dz = tz - e.z;
    const d = Math.hypot(dx, dz);
    if (direct || d < 0.35) {
      const pdx = player.x - e.x; const pdz = player.z - e.z;
      const pd = Math.hypot(pdx, pdz) || 1;
      return { tx: player.x, tz: player.z, sx: pdx / pd, sz: pdz / pd, direct: true, los };
    }
    return { tx, tz, sx: dx / d, sz: dz / d, direct: false, los };
  }

  constructor(
    private readonly scene: THREE.Scene,
    private readonly assets: LoadedAssets,
    private readonly effects: Effects,
    glowTex: THREE.Texture,
    private readonly player: Player,
    private readonly cb: EnemyManagerCallbacks,
  ) {
    this.glowTexture = glowTex;
  }

  spawn(kind: EnemyKind, x: number, z: number, opts: EnemySpawnOpts): Enemy {
    const enemy = new Enemy(kind, x, z, opts, this.assets, this.effects, this.glowTexture);
    this.enemies.push(enemy);
    this.scene.add(enemy.root);
    this.cb.onSpawn(kind, x, z, opts.boss);
    this.effects.spawnBurst(x, 0.1, z, opts.boss ? 'ember' : 'violet');
    return enemy;
  }

  update(dt: number, combatEnabled: boolean): void {
    this.time += dt;
    if (this.levelPlan) this.updateFlow(this.player, dt);
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.alive) e.update(dt, this.player, this.cb, combatEnabled, this.collision, this.steerFor(e, this.player));
    }
    this.separate();
    this.flushDead();
    this.updateDying(dt);
  }

  /** Short, punchy elimination animation: pop, spin and shrink into embers before disposal. */
  private updateDying(dt: number): void {
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      d.t += dt / 0.44;
      const t = Math.min(1, d.t);
      const root = d.enemy.root;
      const pop = 1 + 0.24 * Math.sin(Math.PI * Math.min(1, t * 1.5));
      const shrink = t < 0.32 ? 1 : Math.max(0.001, 1 - Math.pow((t - 0.32) / 0.68, 1.7));
      root.scale.setScalar(Math.max(0.001, d.baseScale * pop * shrink));
      root.rotation.y += d.spin * dt * (4 + t * 12);
      root.rotation.z = Math.sin(t * Math.PI) * 0.42 * d.spin;
      root.position.y += dt * 1.35 * (1 - t);
      if (t >= 1) {
        d.enemy.dispose(this.scene);
        this.dying.splice(i, 1);
      }
    }
  }

  private separate(): void {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.active) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.active) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const min = a.radius + b.radius + 0.18;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const ux = dx / d;
          const uz = dz / d;
          // heavy colossus barely budges
          const aw = a.kind === 'colossus' ? 0.18 : 1;
          const bw = b.kind === 'colossus' ? 0.18 : 1;
          a.x -= ux * push * aw;
          a.z -= uz * push * aw;
          b.x += ux * push * bw;
          b.z += uz * push * bw;
          this.collision.resolveEnemy(a, enemyCollisionRadius(a.kind, a.radius));
          this.collision.resolveEnemy(b, enemyCollisionRadius(b.kind, b.radius));
        }
      }
    }
  }

  flushDead(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.enemies.splice(i, 1);
        this.dying.push({
          enemy: e,
          t: 0,
          baseScale: Math.max(e.scale, e.root.scale.x || e.scale),
          spin: Math.random() < 0.5 ? -1 : 1,
        });
      }
    }
  }

  clear(): void {
    for (const e of this.enemies) e.dispose(this.scene);
    this.enemies.length = 0;
    for (const d of this.dying) d.enemy.dispose(this.scene);
    this.dying.length = 0;
  }

  get aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  get activeCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.active) n++;
    return n;
  }

  get bossAlive(): boolean {
    return this.enemies.some((e) => e.alive && e.boss);
  }
}

void COLORS;
