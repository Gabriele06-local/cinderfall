import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { EnemyKind, WeaponId } from './config';

export interface GameTextures {
  stoneColor: THREE.CanvasTexture;
  stoneRough: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
  flash: THREE.CanvasTexture;
  ring: THREE.CanvasTexture;
}

export interface LoadedAssets {
  arena: THREE.Group;
  sky: THREE.Group;
  kit: THREE.Group;
  weapons: Record<WeaponId, THREE.Group>;
  enemies: Record<EnemyKind, THREE.Group>;
  textures: GameTextures;
}

type ProgressFn = (progress: number, label?: string) => void;

const FILES: Array<{ key: string; url: string }> = [
  { key: 'arena', url: 'arena.glb' },
  { key: 'sky', url: 'sky_islands.glb' },
  { key: 'kit', url: 'level_kit.glb' },
  { key: 'weapon_assault', url: 'weapon_assault.glb' },
  { key: 'weapon_shotgun', url: 'weapon_shotgun.glb' },
  { key: 'weapon_sniper', url: 'weapon_sniper.glb' },
  { key: 'enemy_stalker', url: 'enemy_stalker.glb' },
  { key: 'enemy_warden', url: 'enemy_warden.glb' },
  { key: 'enemy_colossus', url: 'enemy_colossus.glb' },
];

// Emissive tuning: Blender already bakes emissive colors; these values push them into HDR for bloom.
const EMISSIVE: Record<string, { color: number; intensity: number; base?: number }> = {
  Mat_Ember: { color: 0xff5a12, intensity: 1.8, base: 0x260b03 },
  Mat_EmberHot: { color: 0xff821e, intensity: 2.25, base: 0x301004 },
  Mat_RuneCyan: { color: 0x14b6ff, intensity: 1.65, base: 0x05151f },
  Gun_Cyan: { color: 0x14c4ff, intensity: 1.8, base: 0x04121a },
  Gun_Lens: { color: 0xaef4ff, intensity: 2.6, base: 0x06222c },
  Scatter_Ember: { color: 0xff6a18, intensity: 2.0, base: 0x1e0a03 },
  Enemy_Ember: { color: 0xff4a0e, intensity: 1.9, base: 0x220903 },
  Enemy_EmberHot: { color: 0xff7f1c, intensity: 2.35, base: 0x301003 },
  Sky_Ember: { color: 0xff5a1c, intensity: 1.8, base: 0x200a03 },
  Sky_Cyan: { color: 0x18c0ff, intensity: 1.5, base: 0x05131c },
};

function configureMaterial(mat: THREE.Material, textures: GameTextures, kind: 'arena' | 'sky' | 'weapon' | 'enemy'): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return;
  const name = mat.name || '';
  const em = EMISSIVE[name];
  if (em) {
    std.emissive = new THREE.Color(em.color);
    std.emissiveIntensity = em.intensity;
    if (em.base !== undefined) std.color = new THREE.Color(em.base);
    std.metalness = 0;
    std.roughness = 0.34;
    std.toneMapped = true;
  }
  if (kind === 'arena') {
    const floorMats: Record<string, number> = {
      Arena_Basalt: 1,
      Arena_Slate: 1,
      Arena_TileWarm: 1,
      Arena_Deep: 1,
    };
    if (floorMats[name]) {
      std.map = textures.stoneColor;
      std.roughnessMap = textures.stoneRough;
      std.bumpMap = textures.stoneRough;
      std.bumpScale = 0.22;
      std.color = std.color.clone().multiplyScalar(1.25);
      std.roughness = Math.min(1, std.roughness * 1.05);
      std.needsUpdate = true;
    }
    if (name === 'Arena_Metal' || name === 'Arena_Trim') {
      std.envMapIntensity = 1.35;
    }
    if (name === 'Arena_PortalStone' || name === 'Arena_RuneMetal') {
      std.color.multiplyScalar(1.05);
    }
  } else if (kind === 'sky') {
    if (name.startsWith('Sky_Rock')) {
      std.roughness = 0.92;
    }
  } else if (kind === 'weapon') {
    if (!em) {
      std.envMapIntensity = 1.3;
      if (name.includes('Metal') || name.includes('Bronze') || name.includes('Trim')) {
        std.envMapIntensity = 1.8;
      }
    }
  } else if (kind === 'enemy') {
    std.envMapIntensity = 1.15;
    if (!em) std.roughness = Math.max(0.32, std.roughness);
  }
}

function buildStoneTextures(renderer: THREE.WebGLRenderer): { color: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const S = 256;
  const rng = (() => {
    let s = 0x9e3779b9;
    return () => {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return ((s >>> 0) % 100000) / 100000;
    };
  })();
  const grid = 16;
  const lattice = new Float32Array((grid + 1) * (grid + 1));
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();

  const sample = (x: number, y: number, freq: number): number => {
    const fx = x * freq;
    const fy = y * freq;
    const x0 = Math.floor(fx) % grid;
    const y0 = Math.floor(fy) % grid;
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = lattice[y0 * (grid + 1) + x0];
    const b = lattice[y0 * (grid + 1) + x1];
    const c = lattice[y1 * (grid + 1) + x0];
    const d = lattice[y1 * (grid + 1) + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = S;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = S;
  const cctx = colorCanvas.getContext('2d')!;
  const rctx = roughCanvas.getContext('2d')!;
  const cimg = cctx.createImageData(S, S);
  const rimg = rctx.createImageData(S, S);

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const u = px / S;
      const v = py / S;
      // multi-octave cloud noise with a ridged layer for mineral veins
      const n1 = sample(u, v, 4);
      const n2 = sample(u + 0.37, v + 0.11, 8);
      const n3 = sample(u + 0.73, v + 0.51, 16);
      const n4 = sample(u + 0.13, v + 0.89, 32);
      const cloud = n1 * 0.46 + n2 * 0.28 + n3 * 0.17 + n4 * 0.09;
      const ridgeRaw = Math.abs(sample(u + 0.19, v + 0.67, 6) * 2 - 1);
      const vein = Math.pow(1 - Math.min(1, ridgeRaw * 3.2), 7) * 0.25;
      const grain = (rng() - 0.5) * 0.06;
      // Light neutral map; material base color supplies the actual hue.
      let val = 0.74 + (cloud - 0.5) * 0.5 + vein - grain;
      val = Math.max(0, Math.min(1, val));
      const i = (py * S + px) * 4;
      cimg.data[i] = Math.round(255 * val * 0.955);
      cimg.data[i + 1] = Math.round(255 * val * 0.975);
      cimg.data[i + 2] = Math.round(255 * Math.min(1, val * 1.03));
      cimg.data[i + 3] = 255;

      let rough = 0.62 + (1 - cloud) * 0.28 + (vein > 0.05 ? 0.14 : 0);
      rough = Math.max(0.35, Math.min(1, rough));
      const rv = Math.round(255 * rough);
      rimg.data[i] = rv; rimg.data[i + 1] = rv; rimg.data[i + 2] = rv; rimg.data[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  // a few hairline cracks
  cctx.strokeStyle = 'rgba(20,24,34,0.34)';
  cctx.lineWidth = 1;
  for (let k = 0; k < 7; k++) {
    let x = rng() * S;
    let y = rng() * S;
    cctx.beginPath();
    cctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 38;
      y += (rng() - 0.2) * 24;
      cctx.lineTo(x, y);
    }
    cctx.stroke();
  }

  const color = new THREE.CanvasTexture(colorCanvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = color.wrapT = THREE.RepeatWrapping;
  color.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  color.needsUpdate = true;

  const rough = new THREE.CanvasTexture(roughCanvas);
  rough.colorSpace = THREE.NoColorSpace;
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  rough.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  rough.needsUpdate = true;
  return { color, rough };
}

function buildGlowTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFlashTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const cx = S / 2;
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // 4-point star rays
  ctx.translate(cx, cx);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3 + (i % 2) * 0.15);
    const len = i % 2 === 0 ? cx * 0.96 : cx * 0.58;
    const grad = ctx.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -3.2);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRingTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.translate(S / 2, S / 2);
  ctx.strokeStyle = 'rgba(255,255,255,1)';
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = 12;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.24, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function loadAssets(renderer: THREE.WebGLRenderer, onProgress: ProgressFn): Promise<LoadedAssets> {
  const base = `${import.meta.env.BASE_URL}assets/models/`;
  const loader = new GLTFLoader();
  const total = FILES.length;
  let loaded = 0;
  onProgress(0.03, 'FORGIATURA DEGLI ASSET');

  const entries = await Promise.all(
    FILES.map(async (file) => {
      const gltf = await loader.loadAsync(base + file.url);
      loaded++;
      onProgress(0.05 + (loaded / total) * 0.8, 'FORGIATURA DEGLI ASSET');
      return [file.key, gltf.scene] as const;
    }),
  );
  const raw = Object.fromEntries(entries) as Record<string, THREE.Group>;

  onProgress(0.88, 'INTAGLIO DELLE TEXTURE');
  const stone = buildStoneTextures(renderer);
  const textures: GameTextures = {
    stoneColor: stone.color,
    stoneRough: stone.rough,
    glow: buildGlowTexture(),
    flash: buildFlashTexture(),
    ring: buildRingTexture(),
  };
  onProgress(0.97, 'ACCENSIONE DEI MOTORI');

  const configured = new Set<THREE.Material>();
  const configureTree = (root: THREE.Object3D, kind: 'arena' | 'sky' | 'weapon' | 'enemy'): void => {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (configured.has(m)) continue;
        configured.add(m);
        configureMaterial(m, textures, kind);
      }
    });
  };

  configureTree(raw.arena, 'arena');
  configureTree(raw.sky, 'sky');
  configureTree(raw.weapon_assault, 'weapon');
  configureTree(raw.weapon_shotgun, 'weapon');
  configureTree(raw.weapon_sniper, 'weapon');
  for (const k of ['enemy_stalker', 'enemy_warden', 'enemy_colossus'] as const) configureTree(raw[k], 'enemy');

  return {
    arena: raw.arena,
    sky: raw.sky,
    kit: raw.kit,
    weapons: { assault: raw.weapon_assault, shotgun: raw.weapon_shotgun, sniper: raw.weapon_sniper },
    enemies: { stalker: raw.enemy_stalker, warden: raw.enemy_warden, colossus: raw.enemy_colossus },
    textures,
  };
}
