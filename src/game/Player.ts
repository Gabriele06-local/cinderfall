import * as THREE from 'three';
import { ARENA, PLAYER } from './config';
import { clamp, damp, lerp } from './math';
import { ArenaCollision } from './collision';
import type { CollisionWorld } from './collision';

export interface PlayerCallbacks {
  onDamage: (amount: number, sourceX: number, sourceZ: number, died: boolean) => void;
  onDash: () => void;
  onJump: () => void;
  onLand: (strength: number) => void;
  onFootstep: () => void;
  onHeal: (amount: number) => void;
}

export interface PlayerControls {
  moveX: number;
  moveZ: number;
  lookDX: number;
  lookDY: number;
  aiming: boolean;
  allowInput: boolean;
}

const _pos2 = { x: 0, z: 0 };

export class Player {
  readonly camera: THREE.PerspectiveCamera;
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = PLAYER.startYaw;
  pitch = 0;
  health = PLAYER.maxHealth;
  alive = true;
  grounded = true;
  aimFov = PLAYER.aimFov;
  private collision: CollisionWorld = new ArenaCollision();

  // mobility
  dashTimer = 0;
  dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = -1;
  invuln = 0;

  // camera feel
  private recoilPitch = 0;
  private recoilYaw = 0;
  private trauma = 0;
  private bobTime = 0;
  private bobAmount = 0;
  private landDip = 0;
  private landDipVel = 0;
  private roll = 0;
  private fov = PLAYER.baseFov;
  private deathDrop = 0;
  private time = 0;
  hitFlash = 0;

  private aimBlend = 0;

  constructor(camera: THREE.PerspectiveCamera, private readonly cb: PlayerCallbacks) {
    this.camera = camera;
    this.camera.rotation.order = 'YXZ';
    this.camera.near = 0.045;
    this.camera.far = 560;
    this.applyCamera();
    this.camera.updateMatrixWorld();
  }

  setCollision(collision: CollisionWorld): void {
    this.collision = collision;
  }

  /** Teleport/reset onto a level start pad. */
  resetAt(x: number, z: number, yaw: number): void {
    this.reset();
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.pitch = 0;
    this.aimFov = PLAYER.aimFov;
    this.applyCamera();
    this.camera.updateMatrixWorld();
  }

  reset(): void {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = PLAYER.startYaw;
    this.aimFov = PLAYER.aimFov;
    this.pitch = 0;
    this.health = PLAYER.maxHealth;
    this.alive = true;
    this.grounded = true;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invuln = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.trauma = 0;
    this.bobTime = 0;
    this.bobAmount = 0;
    this.landDip = 0;
    this.landDipVel = 0;
    this.roll = 0;
    this.fov = PLAYER.baseFov;
    this.deathDrop = 0;
    this.hitFlash = 0;
    this.aimBlend = 0;
    this.applyCamera();
    this.camera.updateMatrixWorld();
  }

  get maxHealth(): number {
    return PLAYER.maxHealth;
  }

  get dashReadyRatio(): number {
    return 1 - clamp(this.dashCooldown / PLAYER.dashCooldown, 0, 1);
  }

  get isDashing(): boolean {
    return this.dashTimer > 0;
  }

  get dashDir(): { x: number; z: number } {
    return { x: this.dashDirX, z: this.dashDirZ };
  }

  get isLowHealth(): boolean {
    return this.alive && this.health / PLAYER.maxHealth <= 0.32;
  }

  getSpeed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  addShake(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  addRecoil(pitchKick: number, yawKick: number): void {
    this.recoilPitch = Math.min(0.22, this.recoilPitch + pitchKick);
    this.recoilYaw = clamp(this.recoilYaw + yawKick, -0.09, 0.09);
  }

  knockback(dx: number, dz: number, force: number): void {
    this.vx += dx * force;
    this.vz += dz * force;
  }

  tryDash(moveX: number, moveZ: number): boolean {
    if (!this.alive || this.dashCooldown > 0 || this.dashTimer > 0) return false;
    let dx: number;
    let dz: number;
    if (Math.hypot(moveX, moveZ) > 0.15) {
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      dx = rx * moveX + fx * moveZ;
      dz = rz * moveX + fz * moveZ;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
    } else {
      dx = -Math.sin(this.yaw);
      dz = -Math.cos(this.yaw);
    }
    this.dashDirX = dx;
    this.dashDirZ = dz;
    this.dashTimer = PLAYER.dashTime;
    this.dashCooldown = PLAYER.dashCooldown;
    this.invuln = Math.max(this.invuln, PLAYER.dashInvuln);
    this.cb.onDash();
    return true;
  }

  jump(): boolean {
    if (!this.alive || !this.grounded) return false;
    this.vy = PLAYER.jumpSpeed;
    this.grounded = false;
    this.cb.onJump();
    return true;
  }

  heal(amount: number): void {
    if (!this.alive) return;
    const before = this.health;
    this.health = Math.min(PLAYER.maxHealth, this.health + amount);
    const gained = Math.round(this.health - before);
    if (gained > 0) this.cb.onHeal(gained);
  }

  takeDamage(amount: number, sourceX?: number, sourceZ?: number): boolean {
    if (!this.alive) return false;
    if (this.invuln > 0 || this.dashTimer > 0) return false;
    const dmg = Math.max(0, amount);
    this.health = Math.max(0, this.health - dmg);
    this.invuln = PLAYER.hitInvuln;
    this.hitFlash = 1;
    this.addShake(0.46 + Math.min(0.24, dmg * 0.012));
    const died = this.health <= 0;
    if (died) {
      this.alive = false;
      this.vx *= 0.3;
      this.vz *= 0.3;
    }
    this.cb.onDamage(dmg, sourceX ?? this.x, sourceZ ?? this.z, died);
    return true;
  }

  update(dt: number, ctl: PlayerControls): void {
    this.time += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.hitFlash = damp(this.hitFlash, 0, 4.2, dt);
    this.trauma = damp(this.trauma, 0, 2.6, dt);
    this.recoilPitch = damp(this.recoilPitch, 0, 15, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 15, dt);

    if (this.alive && ctl.allowInput) {
      this.yaw -= ctl.lookDX;
      this.pitch = clamp(this.pitch - ctl.lookDY, -1.32, 1.32);
    }

    if (this.alive) {
      const aiming = ctl.aiming && ctl.allowInput;
      this.aimBlend = damp(this.aimBlend, aiming ? 1 : 0, 14, dt);

      const mx = ctl.allowInput ? ctl.moveX : 0;
      const mz = ctl.allowInput ? ctl.moveZ : 0;
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      let wx = rx * mx + fx * mz;
      let wz = rz * mx + fz * mz;
      const wishLen = Math.hypot(wx, wz);
      if (wishLen > 1) {
        wx /= wishLen;
        wz /= wishLen;
      }

      if (this.dashTimer > 0) {
        this.dashTimer = Math.max(0, this.dashTimer - dt);
        const t = this.dashTimer / PLAYER.dashTime;
        const speed = PLAYER.dashSpeed * (0.55 + 0.45 * Math.sqrt(t));
        this.vx = this.dashDirX * speed;
        this.vz = this.dashDirZ * speed;
        if (this.dashTimer === 0) {
          this.vx = this.dashDirX * PLAYER.speed * 1.15;
          this.vz = this.dashDirZ * PLAYER.speed * 1.15;
        }
      } else {
        const maxSpeed = aiming ? PLAYER.aimSpeed : PLAYER.speed;
        if (wishLen > 0.01) {
          const cur = this.vx * wx + this.vz * wz;
          const add = Math.min(maxSpeed - cur, PLAYER.accel * dt);
          if (add > 0) {
            this.vx += wx * add;
            this.vz += wz * add;
          } else {
            // bleed excess speed from a dash / knockback smoothly
            const drag = Math.exp(-4.6 * dt);
            this.vx *= drag;
            this.vz *= drag;
          }
        } else {
          const f = Math.max(0, 1 - PLAYER.friction * dt);
          this.vx *= f;
          this.vz *= f;
          if (Math.abs(this.vx) < 0.01) this.vx = 0;
          if (Math.abs(this.vz) < 0.01) this.vz = 0;
        }
      }

      // vertical motion
      if (!this.grounded) {
        this.vy -= ARENA.gravity * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          const impact = -this.vy;
          this.y = 0;
          this.vy = 0;
          this.grounded = true;
          this.landDipVel -= Math.min(2.6, impact * 0.24);
          if (impact > 4) {
            this.addShake(Math.min(0.28, impact * 0.022));
            this.cb.onLand(Math.min(1, impact / 11));
          }
        }
      }

      // horizontal integration + collision
      _pos2.x = this.x + this.vx * dt;
      _pos2.z = this.z + this.vz * dt;
      this.collision.resolvePlayer(_pos2, PLAYER.radius);
      this.x = _pos2.x;
      this.z = _pos2.z;
    } else {
      // death fall camera
      this.dashTimer = 0;
      this.vx = damp(this.vx, 0, 5, dt);
      this.vz = damp(this.vz, 0, 5, dt);
      this.grounded = true;
    }

    // landing dip spring
    const k = 180;
    const c = 18;
    this.landDipVel += (-this.landDip * k - this.landDipVel * c) * dt;
    this.landDip += this.landDipVel * dt;

    // head bob + footsteps
    const speed = Math.hypot(this.vx, this.vz);
    const speedRatio = clamp(speed / PLAYER.speed, 0, 1.35);
    if (this.grounded && this.alive && speed > 0.4) {
      const prev = this.bobTime;
      this.bobTime += dt * (7.2 + speed * 0.55);
      this.bobAmount = damp(this.bobAmount, Math.min(1.2, speedRatio), 9, dt);
      if (Math.floor(prev / Math.PI) !== Math.floor(this.bobTime / Math.PI)) {
        this.cb.onFootstep();
      }
    } else {
      this.bobAmount = damp(this.bobAmount, 0, 7, dt);
    }

    this.updateCamera(dt);
  }

  private updateCamera(dt: number): void {
    const speedRatio = clamp(this.bobAmount, 0, 1.2);
    const bobY = Math.sin(this.bobTime * 2) * 0.036 * speedRatio;
    const bobX = Math.cos(this.bobTime) * 0.028 * speedRatio;
    const strafeRoll = -Math.cos(this.bobTime) * 0.0075 * speedRatio;
    const targetRoll = strafeRoll + clamp(-this.vx * Math.cos(this.yaw) * 0.0, -0.02, 0.02);

    const baseFov = lerp(PLAYER.baseFov, this.aimFov, this.aimBlend);
    const dashKick = this.dashTimer > 0 ? PLAYER.dashFovKick * (this.dashTimer / PLAYER.dashTime) : 0;
    const targetFov = baseFov + dashKick;
    this.fov = damp(this.fov, targetFov, 12, dt);

    const trauma2 = this.trauma * this.trauma;
    const t = this.time * 34;
    const shakePitch = trauma2 * 0.028 * Math.sin(t * 1.31 + 1.7);
    const shakeYaw = trauma2 * 0.024 * Math.sin(t * 1.73 + 0.3);
    const shakeRoll = trauma2 * 0.038 * Math.sin(t * 1.13 + 4.1);
    const shakeX = trauma2 * 0.1 * Math.sin(t * 2.1);
    const shakeY = trauma2 * 0.085 * Math.sin(t * 2.63 + 2.0);

    this.roll = damp(this.roll, targetRoll, 9, dt);

    const cam = this.camera;
    if (!this.alive) this.deathDrop = damp(this.deathDrop, 1, 2.2, dt);
    else this.deathDrop = 0;
    const dd = this.deathDrop;

    const eye = lerp(ARENA.eyeHeight, 0.52, dd);
    cam.position.set(
      this.x + Math.cos(this.yaw) * bobX * 0.45 + shakeX,
      this.y + eye + bobY + this.landDip * 0.12 + shakeY - dd * 0.1,
      this.z + shakeX * 0.35,
    );
    cam.rotation.y = this.yaw + this.recoilYaw + shakeYaw + dd * 0.18;
    cam.rotation.x = this.pitch + this.recoilPitch + shakePitch - dd * 0.38;
    cam.rotation.z = this.roll + shakeRoll + dd * 0.62;
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  applyCamera(): void {
    const cam = this.camera;
    cam.position.set(this.x, this.y + ARENA.eyeHeight, this.z);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }
}
