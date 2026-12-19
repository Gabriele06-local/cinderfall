import * as THREE from 'three';
import { ARENA } from './config';
import type { Effects } from './Effects';

interface Orb {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  spriteMat: THREE.SpriteMaterial;
  core: THREE.Mesh;
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  radius: number;
  damage: number;
  life: number;
  trailTimer: number;
  spin: number;
  sourceX: number;
  sourceZ: number;
}

export interface ProjectileCallbacks {
  onImpact: (x: number, y: number, z: number, hitPlayer: boolean) => void;
}

export class ProjectileSystem {
  private readonly orbs: Orb[] = [];
  private readonly temp = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly glowTex: THREE.Texture,
    private readonly effects: Effects,
    maxOrbs = 18,
  ) {
    const coreGeo = new THREE.IcosahedronGeometry(0.34, 0);
    const shardGeo = new THREE.TetrahedronGeometry(0.19, 0);
    for (let i = 0; i < maxOrbs; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a, fog: false });
      coreMat.color.setRGB(2.6, 0.95, 0.28);
      const core = new THREE.Mesh(coreGeo, coreMat);
      group.add(core);
      const shardMat = new THREE.MeshBasicMaterial({ color: 0xffc06a, fog: false });
      shardMat.color.setRGB(2.4, 1.2, 0.4);
      for (let k = 0; k < 2; k++) {
        const shard = new THREE.Mesh(shardGeo, shardMat);
        shard.position.set(k === 0 ? 0.36 : -0.34, k === 0 ? 0.12 : -0.1, k === 0 ? 0.1 : -0.14);
        shard.rotation.set(k, k * 1.7, k * 0.5);
        group.add(shard);
      }
      const spriteMat = new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xff6a28, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.setScalar(2.1);
      group.add(sprite);
      group.visible = false;
      this.scene.add(group);
      this.orbs.push({
        group, coreMat, spriteMat, core, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        radius: 0.44, damage: 10, life: 0, trailTimer: 0, spin: 0, sourceX: 0, sourceZ: 0,
      });
    }
  }

  fire(origin: THREE.Vector3, target: THREE.Vector3, speed: number, damage: number): void {
    let orb = this.orbs.find((o) => !o.active);
    if (!orb) orb = this.orbs[0];
    this.temp.set(target.x - origin.x, target.y - origin.y, target.z - origin.z);
    const len = this.temp.length() || 1;
    this.temp.multiplyScalar(1 / len);
    orb.active = true;
    orb.x = origin.x; orb.y = origin.y; orb.z = origin.z;
    orb.vx = this.temp.x * speed; orb.vy = this.temp.y * speed; orb.vz = this.temp.z * speed;
    orb.radius = 0.44;
    orb.damage = damage;
    orb.life = 4.2;
    orb.trailTimer = 0;
    orb.spin = Math.random() * 6.28;
    orb.sourceX = origin.x; orb.sourceZ = origin.z;
    orb.group.visible = true;
    orb.group.position.set(orb.x, orb.y, orb.z);
    orb.group.scale.setScalar(1);
  }

  clear(): void {
    for (const o of this.orbs) {
      o.active = false;
      o.group.visible = false;
    }
  }

  update(dt: number, player: { x: number; y: number; z: number; takeDamage: (amount: number, sx?: number, sz?: number) => boolean }, cb: ProjectileCallbacks): void {
    for (const o of this.orbs) {
      if (!o.active) continue;
      o.life -= dt;
      if (o.life <= 0) {
        this.deactivate(o);
        continue;
      }
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      o.spin += dt * 7.5;
      o.group.position.set(o.x, o.y, o.z);
      o.core.rotation.set(o.spin * 0.8, o.spin, o.spin * 0.5);
      o.trailTimer -= dt;
      if (o.trailTimer <= 0) {
        o.trailTimer = 0.024;
        this.effects.trail(o.x, o.y, o.z, o.vx * -0.06 + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.5, o.vz * -0.06 + (Math.random() - 0.5) * 0.4, 'ember', 0.46, 0.28, 1.0);
      }

      // player hit (3D distance to torso capsule center)
      const px = player.x - o.x;
      const py = (player.y + 1.05) - o.y;
      const pz = player.z - o.z;
      const hitR = o.radius + 0.46;
      if (px * px + py * py + pz * pz < hitR * hitR) {
        player.takeDamage(o.damage, o.sourceX, o.sourceZ);
        this.effects.impact(this.temp.set(o.x, o.y, o.z), new THREE.Vector3(-o.vx, -o.vy, -o.vz).normalize(), 'ember', 10, 1.1);
        cb.onImpact(o.x, o.y, o.z, true);
        this.deactivate(o);
        continue;
      }

      // obstacles
      let blocked = false;
      for (const c of ARENA.obstacles) {
        if (o.y > c.h + 0.2) continue;
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        if (dx * dx + dz * dz < (c.r * 0.94 + o.radius * 0.4) ** 2) {
          blocked = true; break;
        }
      }
      if (!blocked) {
        const fromCenter = Math.hypot(o.x, o.z);
        if (fromCenter > 21.2) blocked = true;
        if (o.y < 0.12) blocked = true;
      }
      if (blocked) {
        const inv = 1 / (Math.hypot(o.vx, o.vy, o.vz) || 1);
        this.effects.impact(
          this.temp.set(o.x, Math.max(0.15, o.y), o.z),
          new THREE.Vector3(-o.vx * inv, -o.vy * inv, -o.vz * inv),
          'ember', 12, 1.2,
        );
        cb.onImpact(o.x, Math.max(0.15, o.y), o.z, false);
        this.deactivate(o);
      }
    }
  }

  private deactivate(o: Orb): void {
    o.active = false;
    o.group.visible = false;
  }
}
