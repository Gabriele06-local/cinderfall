import * as THREE from 'three';
import { WAVE } from './config';
import { ArenaCollision } from './collision';
import type { CollisionWorld } from './collision';

interface Pickup {
  group: THREE.Group;
  crystal: THREE.Mesh;
  ring: THREE.Mesh;
  sprite: THREE.Sprite;
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  age: number;
  landed: boolean;
  phase: number;
  magnet: boolean;
  amount: number;
}

export interface PickupCallbacks {
  onCollect: (x: number, y: number, z: number, amount: number) => void;
}

export class PickupSystem {
  private readonly pickups: Pickup[] = [];
  private collision: CollisionWorld = new ArenaCollision();

  setCollision(collision: CollisionWorld): void {
    this.collision = collision;
  }

  constructor(scene: THREE.Scene, glowTex: THREE.Texture, maxPickups = 10) {
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x0a2a23, emissive: 0x38ffb4, emissiveIntensity: 2.9, roughness: 0.22, metalness: 0.15, flatShading: true,
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x62ffc6, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    ringMat.color.setRGB(0.55, 2.2, 1.45);
    const crystalGeo = new THREE.OctahedronGeometry(0.3, 0);
    const innerGeo = new THREE.OctahedronGeometry(0.17, 0);
    const ringGeo = new THREE.TorusGeometry(0.48, 0.026, 5, 28);
    for (let i = 0; i < maxPickups; i++) {
      const group = new THREE.Group();
      const crystal = new THREE.Mesh(crystalGeo, crystalMat);
      crystal.scale.set(1, 1.45, 1);
      crystal.castShadow = true;
      const inner = new THREE.Mesh(innerGeo, new THREE.MeshBasicMaterial({ color: 0xd9fff1, fog: false }));
      inner.scale.set(1, 1.5, 1);
      crystal.add(inner);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      const spriteMat = new THREE.SpriteMaterial({
        map: glowTex, color: 0x4dffbd, transparent: true, opacity: 0.72,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.setScalar(2.4);
      group.add(sprite, crystal, ring);
      group.visible = false;
      scene.add(group);
      this.pickups.push({
        group, crystal, ring, sprite, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        life: 0, age: 0, landed: false, phase: 0, magnet: false, amount: 24,
      });
    }
  }

  spawn(x: number, z: number, amount = 24): void {
    let p = this.pickups.find((q) => !q.active);
    if (!p) p = this.pickups[0];
    const a = Math.random() * Math.PI * 2;
    p.active = true;
    p.x = x; p.y = 1.1; p.z = z;
    p.vx = Math.cos(a) * 1.8; p.vy = 4.6; p.vz = Math.sin(a) * 1.8;
    p.life = WAVE.pickupLifetime;
    p.age = 0;
    p.landed = false;
    p.phase = Math.random() * 6.28;
    p.magnet = false;
    p.amount = amount;
    p.group.visible = true;
    p.group.scale.setScalar(0.05);
    p.group.position.set(x, 1.1, z);
  }

  clear(): void {
    for (const p of this.pickups) {
      p.active = false;
      p.group.visible = false;
    }
  }

  update(dt: number, player: { x: number; y: number; z: number; alive: boolean; health: number; maxHealth: number }, cb: PickupCallbacks): void {
    for (const p of this.pickups) {
      if (!p.active) continue;
      p.age += dt;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.group.visible = false;
        continue;
      }
      const popIn = Math.min(1, p.age * 6);
      if (!p.landed) {
        p.vy -= 13 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vx *= Math.exp(-1.3 * dt); p.vz *= Math.exp(-1.3 * dt);
        if (p.y <= 1.05) {
          p.y = 1.05;
          if (Math.abs(p.vy) > 1.2) {
            p.vy = -p.vy * 0.28;
            p.vx *= 0.5; p.vz *= 0.5;
          } else {
            p.landed = true;
            p.vy = 0;
          }
        }
        // keep inside the playable region (arena radius or generated floor cells)
        const probe = { x: p.x, z: p.z };
        this.collision.pickupClamp(probe);
        p.x = probe.x; p.z = probe.z;
      } else {
        p.y = 1.08 + Math.sin(p.age * 2.8 + p.phase) * 0.14;
      }

      // magnet toward the player (only when missing health)
      if (player.alive && player.health < player.maxHealth) {
        const dx = player.x - p.x;
        const dy = player.y + 1.0 - p.y;
        const dz = player.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < WAVE.pickupMagnet) p.magnet = true;
        if (p.magnet) {
          p.landed = true;
          const full = Math.hypot(dx, dy, dz) || 1;
          const pull = Math.min(24, 8 + p.age * 5 + (WAVE.pickupMagnet - dist) * 3.5);
          p.x += (dx / full) * pull * dt;
          p.y += (dy / full) * pull * dt;
          p.z += (dz / full) * pull * dt;
        }
        const cdx = player.x - p.x;
        const cdy = player.y + 1.05 - p.y;
        const cdz = player.z - p.z;
        if (cdx * cdx + cdy * cdy + cdz * cdz < WAVE.pickupRadius * WAVE.pickupRadius) {
          cb.onCollect(p.x, p.y, p.z, p.amount);
          p.active = false;
          p.group.visible = false;
          continue;
        }
      }

      // visuals
      p.crystal.rotation.y += dt * 2.3;
      p.crystal.rotation.z = Math.sin(p.age * 1.7 + p.phase) * 0.16;
      p.ring.rotation.z += dt * 1.6;
      p.ring.rotation.x = Math.PI / 2 + Math.sin(p.age * 1.4 + p.phase) * 0.3;
      const blink = p.life < 3 ? (Math.sin(p.age * 28) > 0 ? 0.35 : 1) : 1;
      p.sprite.material.opacity = (0.58 + 0.16 * Math.sin(p.age * 4 + p.phase)) * blink;
      const popScale = (popIn < 1 ? 0.05 + popIn * 0.95 : 1) * (1 + Math.sin(p.age * 3.1 + p.phase) * 0.05);
      p.group.scale.setScalar(popScale * blink);
      p.group.position.set(p.x, p.y, p.z);
    }
  }

  get activeCount(): number {
    return this.pickups.filter((p) => p.active).length;
  }
}
