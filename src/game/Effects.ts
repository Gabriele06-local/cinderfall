import * as THREE from 'three';
import type { GameTextures } from './assets';
import type { GlowPalette } from './level/themes';

export type Palette = 'ember' | 'cyan' | 'violet' | 'heal' | 'white';

const PARTICLE_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float size = aSize * uScale / max(0.25, -mv.z);
  gl_PointSize = min(size, 220.0);
  gl_Position = projectionMatrix * mv;
}
`;

const PARTICLE_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = smoothstep(1.0, 0.0, d);
  a = pow(a, 1.8);
  float core = pow(smoothstep(0.55, 0.0, d), 2.0);
  vec3 c = vColor * (0.8 + core * 1.6);
  gl_FragColor = vec4(c, a * vAlpha);
}
`;

const PALETTES: Record<Palette, { start: [number, number, number]; end: [number, number, number] }> = {
  ember: { start: [2.4, 1.15, 0.36], end: [0.8, 0.12, 0.03] },
  cyan: { start: [0.7, 1.8, 2.6], end: [0.06, 0.35, 0.9] },
  violet: { start: [1.7, 0.75, 2.6], end: [0.35, 0.1, 0.8] },
  heal: { start: [0.7, 2.6, 1.7], end: [0.05, 0.6, 0.45] },
  white: { start: [2.8, 2.5, 2.1], end: [1.0, 0.35, 0.1] },
};

interface Particle {
  life: number;
  max: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size0: number; size1: number;
  c0: [number, number, number];
  c1: [number, number, number];
  drag: number;
  gravity: number;
  fadeIn: number;
}

interface Beam {
  mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  life: number;
  max: number;
  width: number;
}

interface RingFx {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  max: number;
  start: number;
  end: number;
  color: THREE.Color;
  vertical: boolean;
}

interface SpriteFx {
  sprite: THREE.Sprite;
  life: number;
  max: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
}

interface Debris {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  wx: number; wy: number; wz: number;
  scale: number;
  life: number;
  max: number;
}

interface FlashLight {
  light: THREE.PointLight;
  life: number;
  max: number;
  power: number;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c1 = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export class Effects {
  private readonly capacity: number;
  private readonly geometry: THREE.BufferGeometry;
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly posArr: Float32Array;
  private readonly colArr: Float32Array;
  private readonly sizeArr: Float32Array;
  private readonly alphaArr: Float32Array;
  private readonly particles: Particle[] = [];
  private cursor = 0;

  private readonly beams: Beam[] = [];
  private beamCursor = 0;
  private readonly rings: RingFx[] = [];
  private ringCursor = 0;
  private readonly sprites: SpriteFx[] = [];
  private spriteCursor = 0;
  private readonly lights: FlashLight[] = [];

  private readonly debrisCount: number;
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debris: Debris[] = [];
  private debrisCursor = 0;
  private readonly dummy = new THREE.Object3D();

  private readonly lowPower: boolean;
  private readonly flameAcc = [0, 0, 0, 0];
  private readonly textureFlash: THREE.CanvasTexture;
  private readonly textureGlow: THREE.CanvasTexture;
  private time = 0;

  constructor(
    private readonly scene: THREE.Scene,
    textures: GameTextures,
    lowPower: boolean,
  ) {
    this.lowPower = lowPower;
    this.textureFlash = textures.flash;
    this.textureGlow = textures.glow;
    this.capacity = lowPower ? 820 : 1700;

    this.posArr = new Float32Array(this.capacity * 3);
    this.colArr = new Float32Array(this.capacity * 3);
    this.sizeArr = new Float32Array(this.capacity);
    this.alphaArr = new Float32Array(this.capacity);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizeArr, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphaArr, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: { uScale: { value: 700 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.scene.add(this.points);
    for (let i = 0; i < this.capacity; i++) {
      this.particles.push({
        life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size0: 0, size1: 0,
        c0: [1, 1, 1], c1: [1, 1, 1], drag: 0, gravity: 0, fadeIn: 0.05,
      });
    }

    // beams
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    beamGeo.translate(0, 0.5, 0); // base at origin, extends +Y so scaling is along length
    const beamCount = lowPower ? 20 : 30;
    for (let i = 0; i < beamCount; i++) {
      const bm = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const mesh = new THREE.Mesh(beamGeo, bm);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 7;
      this.scene.add(mesh);
      this.beams.push({ mesh, life: 0, max: 0.07, width: 0.035 });
    }

    // shockwave rings
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 56);
    const ringCount = lowPower ? 6 : 9;
    for (let i = 0; i < ringCount; i++) {
      const rm = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      const mesh = new THREE.Mesh(ringGeo, rm);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.scene.add(mesh);
      this.rings.push({ mesh, life: 0, max: 0.35, start: 1, end: 3, color: new THREE.Color(1, 1, 1), vertical: false });
    }

    // sprite flashes
    const spriteCount = lowPower ? 12 : 20;
    for (let i = 0; i < spriteCount; i++) {
      const sm = new THREE.SpriteMaterial({
        map: this.textureFlash, color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.visible = false;
      sp.renderOrder = 9;
      this.scene.add(sp);
      this.sprites.push({ sprite: sp, life: 0, max: 0.1, startScale: 1, endScale: 2, startOpacity: 1 });
    }

    // dynamic flash lights (always in scene, cost included in shader light count)
    const lightCount = lowPower ? 1 : 2;
    for (let i = 0; i < lightCount; i++) {
      const light = new THREE.PointLight(0xff7a2a, 0, 14, 2);
      this.scene.add(light);
      this.lights.push({ light, life: 0, max: 0.2, power: 0 });
    }

    // low-poly debris
    this.debrisCount = lowPower ? 56 : 96;
    const dGeo = new THREE.TetrahedronGeometry(0.24, 0);
    const dMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.25, flatShading: true });
    this.debrisMesh = new THREE.InstancedMesh(dGeo, dMat, this.debrisCount);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = false;
    this.debrisMesh.receiveShadow = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.debrisCount; i++) {
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, _c1.setRGB(0.2, 0.18, 0.25));
      this.debris.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, scale: 0, life: 0, max: 1 });
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.debrisMesh);
  }

  resize(pixelHeight: number, fovDeg: number): void {
    const scale = (pixelHeight * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
    this.points.material.uniforms.uScale.value = scale;
  }

  clear(): void {
    for (const p of this.particles) p.life = 0;
    this.alphaArr.fill(0);
    for (let i = 0; i < this.capacity; i++) this.sizeArr[i] = 0;
    (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    for (const b of this.beams) { b.life = 0; b.mesh.visible = false; }
    for (const r of this.rings) { r.life = 0; r.mesh.visible = false; }
    for (const s of this.sprites) { s.life = 0; s.sprite.visible = false; }
    for (const l of this.lights) { l.life = 0; l.light.intensity = 0; }
    for (let i = 0; i < this.debrisCount; i++) {
      const d = this.debris[i];
      d.life = 0; d.scale = 0;
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ particles
  private emit(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size0: number, size1: number,
    palette: Palette, drag: number, gravity: number, brightness = 1,
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;
    p.life = life; p.max = life;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.size0 = size0; p.size1 = size1;
    const pal = PALETTES[palette];
    p.c0[0] = pal.start[0] * brightness; p.c0[1] = pal.start[1] * brightness; p.c0[2] = pal.start[2] * brightness;
    p.c1[0] = pal.end[0] * brightness; p.c1[1] = pal.end[1] * brightness; p.c1[2] = pal.end[2] * brightness;
    p.drag = drag; p.gravity = gravity; p.fadeIn = 0.02;
  }

  /** Emit fire tongues / energy embers from the active accent nodes. Call every frame with dt. */
  emitBraziers(points: THREE.Vector3[], dt: number, palette: GlowPalette = 'ember'): void {
    const rates = this.lowPower ? [9, 9, 9, 9] : [15, 15, 15, 15];
    for (let i = 0; i < 4 && i < points.length; i++) {
      this.flameAcc[i] += dt * rates[i];
      const origin = points[i];
      while (this.flameAcc[i] >= 1) {
        this.flameAcc[i] -= 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.36;
        this.emit(
          origin.x + Math.cos(a) * r, origin.y - 0.5 + Math.random() * 0.16, origin.z + Math.sin(a) * r,
          (Math.random() - 0.5) * 0.35 - Math.cos(a) * 0.25, 1.3 + Math.random() * 1.7, (Math.random() - 0.5) * 0.35 - Math.sin(a) * 0.25,
          0.45 + Math.random() * 0.5, 0.72, 0.12,
          Math.random() > 0.45 ? palette : 'white', 0.6, -0.4, 0.95,
        );
        if (Math.random() < 0.16) {
          this.emit(
            origin.x, origin.y - 0.2, origin.z,
            (Math.random() - 0.5) * 1.8, 1.6 + Math.random() * 2.2, (Math.random() - 0.5) * 1.8,
            0.7 + Math.random() * 0.6, 0.14, 0.04, palette, 0.4, 0.8, 1.2,
          );
        }
      }
    }
  }

  // ------------------------------------------------------------ public spawners
  muzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, color: number, scale = 1, palette: Palette = 'ember'): void {
    const sp = this.getSprite();
    if (sp) {
      sp.sprite.material.map = this.textureFlash;
      sp.sprite.material.color.set(color);
      sp.sprite.position.copy(pos).addScaledVector(dir, 0.08);
      sp.sprite.material.rotation = Math.random() * Math.PI * 2;
      sp.sprite.visible = true;
      sp.life = 0.065; sp.max = 0.065;
      sp.startScale = 0.75 * scale; sp.endScale = 1.15 * scale; sp.startOpacity = 1;
    }
    this.flashLight(pos, color, 22 * scale, 0.075);
    for (let i = 0; i < 4; i++) {
      const spd = 3 + Math.random() * 6;
      this.emit(
        pos.x, pos.y, pos.z,
        dir.x * spd + (Math.random() - 0.5) * 2.2, dir.y * spd + (Math.random() - 0.5) * 1.6 + 0.3, dir.z * spd + (Math.random() - 0.5) * 2.2,
        0.1 + Math.random() * 0.12, 0.18 * scale, 0.03, palette, 4.0, 1.0, 1.2,
      );
    }
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, colorHex: string, width = 0.035, life = 0.075): void {
    const b = this.beams[this.beamCursor];
    this.beamCursor = (this.beamCursor + 1) % this.beams.length;
    _v1.subVectors(to, from);
    const len = _v1.length();
    if (len < 0.001) return;
    _v1.multiplyScalar(1 / len);
    b.mesh.position.copy(from);
    b.mesh.quaternion.setFromUnitVectors(UP, _v1);
    b.mesh.scale.set(width, len, width);
    b.mesh.visible = true;
    b.life = life; b.max = life; b.width = width;
    const c = _c1.set(colorHex);
    b.mesh.material.color.setRGB(c.r * 2.2, c.g * 2.2, c.b * 2.2);
    b.mesh.material.opacity = 1;
  }

  impact(point: THREE.Vector3, normal: THREE.Vector3, palette: Palette = 'ember', count = 8, scale = 1, light = true): void {
    const pal = PALETTES[palette];
    for (let i = 0; i < count; i++) {
      const sp = 1.8 + Math.random() * 4.6;
      _v2.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      _v2.multiplyScalar(1.2 + Math.random() * 2.2).addScaledVector(normal, 1.4 + Math.random() * 2.4).normalize();
      this.emit(
        point.x + normal.x * 0.03, point.y + normal.y * 0.03, point.z + normal.z * 0.03,
        _v2.x * sp, _v2.y * sp + 0.8, _v2.z * sp,
        0.22 + Math.random() * 0.32, (0.14 + Math.random() * 0.12) * scale, 0.03 * scale,
        Math.random() < 0.3 ? 'white' : palette, 1.8, 8.0, 1.25,
      );
    }
    // brief flash sprite
    const sp = this.getSprite();
    if (sp) {
      sp.sprite.material.map = this.textureFlash;
      const col = new THREE.Color(pal.start[0] / 2.8, pal.start[1] / 2.8, pal.start[2] / 2.8);
      sp.sprite.material.color.copy(col);
      sp.sprite.position.copy(point).addScaledVector(normal, 0.06);
      sp.sprite.material.rotation = Math.random() * 6.28;
      sp.sprite.visible = true;
      sp.life = 0.09; sp.max = 0.09;
      sp.startScale = 0.55 * scale; sp.endScale = 0.95 * scale; sp.startOpacity = 0.95;
    }
    if (light) this.flashLight(point, palette === 'cyan' || palette === 'heal' ? 0x55ddff : 0xff8a3c, 5 * scale, 0.06);
  }

  trail(x: number, y: number, z: number, vx: number, vy: number, vz: number, palette: Palette, size = 0.22, life = 0.32, brightness = 1): void {
    this.emit(x, y, z, vx, vy, vz, life, size, size * 0.15, palette, 1.6, 0, brightness);
  }

  dashBurst(x: number, y: number, z: number, dx: number, dz: number): void {
    for (let i = 0; i < 18; i++) {
      const side = (Math.random() - 0.5) * 2.6;
      const up = Math.random() * 1.3 - 0.2;
      this.emit(
        x + (Math.random() - 0.5) * 0.5, y + 0.4 + Math.random() * 1.1, z + (Math.random() - 0.5) * 0.5,
        -dx * (1.4 + Math.random() * 2.6) + dz * side, up, -dz * (1.4 + Math.random() * 2.6) - dx * side,
        0.24 + Math.random() * 0.22, 0.24 + Math.random() * 0.14, 0.04, 'cyan', 2.6, 0, 1.2,
      );
    }
    this.flashLight(_v1.set(x, y + 1, z), 0x39cfff, 12, 0.14);
  }

  pickupBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2.4;
      this.emit(x, y, z, Math.cos(a) * sp, 1.6 + Math.random() * 2.8, Math.sin(a) * sp, 0.4 + Math.random() * 0.35, 0.2, 0.04, 'heal', 2.2, 2.5, 1.1);
    }
    const sp = this.getSprite();
    if (sp) {
      sp.sprite.material.map = this.textureGlow;
      sp.sprite.material.color.set(0x62ffc6);
      sp.sprite.position.set(x, y, z);
      sp.sprite.material.rotation = 0;
      sp.sprite.visible = true;
      sp.life = 0.28; sp.max = 0.28; sp.startScale = 0.6; sp.endScale = 2.8; sp.startOpacity = 0.9;
    }
    this.flashLight(_v1.set(x, y, z), 0x55ffbf, 10, 0.22);
  }

  spawnBurst(x: number, y: number, z: number, palette: Palette = 'violet'): void {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.5 + Math.random() * 0.7;
      this.emit(x + Math.cos(a) * r, y + Math.random() * 2.2, z + Math.sin(a) * r, -Math.cos(a) * 0.6, 0.8 + Math.random() * 1.4, -Math.sin(a) * 0.6,
        0.3 + Math.random() * 0.25, 0.25, 0.05, palette, 2.4, -0.5, 1.1);
    }
  }

  explosion(x: number, y: number, z: number, palette: Palette = 'ember', power = 1, debrisCount = 10, debrisPalette: 'enemy' | 'cyan' | 'hot' = 'enemy'): void {
    const count = Math.round((this.lowPower ? 20 : 34) * power);
    const pal = PALETTES[palette];
    for (let i = 0; i < count; i++) {
      _v2.set(Math.random() * 2 - 1, Math.random() * 2 - 0.6, Math.random() * 2 - 1).normalize();
      const sp = (2.5 + Math.random() * 8.5) * Math.sqrt(power);
      this.emit(
        x + _v2.x * 0.25, y + _v2.y * 0.25 + 0.15, z + _v2.z * 0.25,
        _v2.x * sp, Math.abs(_v2.y) * sp * 0.85 + 1.2, _v2.z * sp,
        0.35 + Math.random() * 0.55, (0.28 + Math.random() * 0.26) * Math.sqrt(power), 0.045,
        Math.random() < 0.25 ? 'white' : palette, 1.7, 7.5, 1.25,
      );
    }
    // lingering embers
    for (let i = 0; i < Math.round(8 * power); i++) {
      const a = Math.random() * 6.28;
      const r = 0.4 + Math.random() * 1.6 * power;
      this.emit(x + Math.cos(a) * r, y + Math.random() * 1.2, z + Math.sin(a) * r, (Math.random() - 0.5) * 0.9, 1.2 + Math.random() * 1.9, (Math.random() - 0.5) * 0.9,
        0.7 + Math.random() * 0.6, 0.16, 0.03, palette, 1.1, -0.4, 1.1);
    }
    const sp = this.getSprite();
    if (sp) {
      sp.sprite.material.map = this.textureFlash;
      sp.sprite.material.color.setRGB(pal.start[0] / 3, pal.start[1] / 3, pal.start[2] / 3).lerp(_c1.set(0xffd9a6), 0.25);
      sp.sprite.position.set(x, y, z);
      sp.sprite.material.rotation = Math.random() * 6.28;
      sp.sprite.visible = true;
      sp.life = 0.16; sp.max = 0.16;
      sp.startScale = 2.8 * power; sp.endScale = 5.8 * power; sp.startOpacity = 1;
    }
    const color = palette === 'cyan' || palette === 'heal' ? 0x4cd9ff : palette === 'violet' ? 0xa36bff : 0xff7a2a;
    this.flashLight(_v1.set(x, y + 0.4, z), color, 46 * power, 0.24);
    this.shockwave(x, 0.12, z, color, 0.5 * power, 2.8 * Math.sqrt(power), 0.36 + 0.08 * power);
    if (debrisCount > 0) this.spawnDebris(x, y, z, debrisCount, debrisPalette, power);
  }

  shockwave(x: number, y: number, z: number, color: number, startRadius: number, endRadius: number, life = 0.4): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.mesh.position.set(x, y, z);
    r.mesh.rotation.set(-Math.PI / 2, 0, 0);
    r.mesh.visible = true;
    r.mesh.scale.setScalar(startRadius);
    r.mesh.material.color.set(color).multiplyScalar(1.8);
    r.mesh.material.opacity = 0.95;
    r.life = life; r.max = life; r.start = startRadius; r.end = endRadius; r.color.set(color);
  }

  spawnDebris(x: number, y: number, z: number, count: number, palette: 'enemy' | 'cyan' | 'hot', power = 1): void {
    for (let i = 0; i < count; i++) {
      const d = this.debris[this.debrisCursor];
      const idx = this.debrisCursor;
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      const a = Math.random() * 6.28;
      const sp = (1.8 + Math.random() * 4.8) * Math.sqrt(power);
      d.x = x + Math.cos(a) * 0.25;
      d.y = y + (Math.random() - 0.25) * 0.7;
      d.z = z + Math.sin(a) * 0.25;
      d.vx = Math.cos(a) * sp;
      d.vy = 2.4 + Math.random() * 4.8 * Math.sqrt(power);
      d.vz = Math.sin(a) * sp;
      d.rx = Math.random() * 6.28; d.ry = Math.random() * 6.28; d.rz = Math.random() * 6.28;
      d.wx = (Math.random() - 0.5) * 14; d.wy = (Math.random() - 0.5) * 14; d.wz = (Math.random() - 0.5) * 14;
      d.scale = (0.45 + Math.random() * 0.85) * Math.sqrt(power);
      d.life = 1.0 + Math.random() * 0.7;
      d.max = d.life;
      if (palette === 'enemy') {
        const hot = Math.random() < 0.3;
        if (hot) _c1.setRGB(2.2, 0.75, 0.16);
        else {
          const v = 0.2 + Math.random() * 0.2;
          _c1.setRGB(v * 0.8, v * 0.76, v * 1.05);
        }
      } else if (palette === 'cyan') {
        _c1.setRGB(0.2, Math.random() < 0.4 ? 2.0 : 0.9, 2.4);
      } else {
        _c1.setRGB(2.2, 0.8 + Math.random() * 0.5, 0.25);
      }
      this.debrisMesh.setColorAt(idx, _c1);
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  private flashLight(pos: THREE.Vector3, color: number, power: number, life: number): void {
    let target = this.lights[0];
    for (const l of this.lights) {
      if (l.life <= 0) { target = l; break; }
      if (l.life / l.max < target.life / target.max) target = l;
    }
    target.light.position.copy(pos);
    target.light.color.set(color);
    target.light.intensity = power;
    target.power = power;
    target.life = life;
    target.max = life;
  }

  private getSprite(): SpriteFx | null {
    for (let k = 0; k < this.sprites.length; k++) {
      const s = this.sprites[(this.spriteCursor + k) % this.sprites.length];
      if (s.life <= 0) {
        this.spriteCursor = (this.spriteCursor + k + 1) % this.sprites.length;
        return s;
      }
    }
    const s = this.sprites[this.spriteCursor];
    this.spriteCursor = (this.spriteCursor + 1) % this.sprites.length;
    return s;
  }

  // ------------------------------------------------------------ update
  update(dt: number): void {
    this.time += dt;
    const pos = this.posArr;
    const col = this.colArr;
    const sizes = this.sizeArr;
    const alphas = this.alphaArr;

    for (let i = 0; i < this.capacity; i++) {
      const p = this.particles[i];
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          alphas[i] = 0;
          sizes[i] = 0;
          continue;
        }
        const t = 1 - p.life / p.max;
        const dragF = Math.exp(-p.drag * dt);
        p.vx *= dragF; p.vz *= dragF;
        p.vy -= p.gravity * dt;
        p.vy *= dragF;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.03 && p.gravity > 0) {
          p.y = 0.03;
          p.vy = Math.abs(p.vy) * 0.35;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        const inv = 1 - t;
        col[i * 3] = p.c0[0] * inv + p.c1[0] * t;
        col[i * 3 + 1] = p.c0[1] * inv + p.c1[1] * t;
        col[i * 3 + 2] = p.c0[2] * inv + p.c1[2] * t;
        sizes[i] = p.size0 + (p.size1 - p.size0) * t;
        const fade = Math.min(1, t / 0.08) * Math.pow(1 - t, 0.85);
        alphas[i] = Math.max(0, fade);
      }
    }
    const geoAttrs = this.geometry.attributes;
    (geoAttrs.position as THREE.BufferAttribute).needsUpdate = true;
    (geoAttrs.aColor as THREE.BufferAttribute).needsUpdate = true;
    (geoAttrs.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geoAttrs.aAlpha as THREE.BufferAttribute).needsUpdate = true;

    // beams
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        continue;
      }
      const t = b.life / b.max;
      b.mesh.material.opacity = t;
      const w = b.width * (0.55 + 0.65 * t);
      b.mesh.scale.x = w;
      b.mesh.scale.z = w;
    }

    // rings
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.max;
      const ease = 1 - Math.pow(1 - t, 2.4);
      const rad = r.start + (r.end - r.start) * ease;
      r.mesh.scale.setScalar(rad);
      r.mesh.material.opacity = Math.pow(1 - t, 1.7) * 0.95;
    }

    // sprites
    for (const s of this.sprites) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.visible = false;
        continue;
      }
      const t = 1 - s.life / s.max;
      const sc = s.startScale + (s.endScale - s.startScale) * Math.sqrt(t);
      s.sprite.scale.setScalar(sc);
      s.sprite.material.opacity = s.startOpacity * Math.pow(1 - t, 1.25);
    }

    // flash lights
    for (const l of this.lights) {
      if (l.life <= 0) {
        if (l.light.intensity !== 0) l.light.intensity = 0;
        continue;
      }
      l.life -= dt;
      const t = Math.max(0, l.life / l.max);
      l.light.intensity = l.power * t * t;
      if (l.life <= 0) l.light.intensity = 0;
    }

    // debris physics
    let debrisDirty = false;
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      debrisDirty = true;
      if (d.life <= 0) {
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      d.vy -= 19 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < 0.07) {
        d.y = 0.07;
        d.vy = Math.abs(d.vy) * 0.32;
        d.vx *= 0.72; d.vz *= 0.72;
        d.wx *= 0.6; d.wz *= 0.6;
        if (Math.abs(d.vy) < 0.4) d.vy = 0;
      }
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      const fade = d.life < 0.3 ? d.life / 0.3 : 1;
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(d.rx, d.ry, d.rz);
      this.dummy.scale.setScalar(d.scale * fade);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (debrisDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;
  }
}
