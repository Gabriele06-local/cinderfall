import * as THREE from 'three';
import type { LevelPlan } from './types';
import type { GameTextures } from '../assets';

const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BEAM_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uTime;
uniform float uActive;
varying vec2 vUv;
void main() {
  float fade = pow(1.0 - vUv.y, 1.35) * smoothstep(0.0, 0.045, vUv.y);
  float stripes = 0.5 + 0.5 * sin(vUv.x * 62.8318 + vUv.y * 26.0 - uTime * (2.2 + uActive * 3.5));
  float bands = 0.5 + 0.5 * sin(vUv.y * 64.0 - uTime * (4.0 + uActive * 4.0));
  float strength = mix(0.26, 1.0, uActive);
  float alpha = fade * (0.16 + stripes * 0.2 + bands * 0.12) * strength * mix(0.55, 1.35, uActive);
  vec3 col = uColor * (0.9 + uActive * 1.35) * (0.7 + stripes * 0.55);
  gl_FragColor = vec4(col, alpha);
}
`;

const KIT_KEYS = [
  'Kit_FloorA', 'Kit_FloorB', 'Kit_FloorC', 'Kit_FloorInlay',
  'Kit_Wall', 'Kit_WallGlow', 'Kit_Post',
  'Kit_CoverLow', 'Kit_CoverAccent', 'Kit_CoverTall', 'Kit_CoverTallAccent',
  'Kit_GateFrame', 'Kit_GateGlow', 'Kit_PadBase', 'Kit_StartPad', 'Kit_ExitPad',
  'Kit_Crystal', 'Kit_Brazier', 'Kit_BrazierGlow', 'Kit_Rubble',
] as const;

type KitKey = (typeof KIT_KEYS)[number];

interface KitMaterials {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  cover: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  cyan: THREE.MeshStandardMaterial;
  portal: THREE.MeshStandardMaterial;
}

interface ExitFx {
  group: THREE.Group;
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  padMat: THREE.MeshStandardMaterial;
  ringA: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  ringB: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  innerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  sprite: THREE.Sprite;
  color: THREE.Color;
}

const _m = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Builds procedural level geometry from the Blender kit using instancing, applies the theme palette
 * and drives the exit portal effect. Collision/navigation live in nav.ts + generator.ts.
 */
export class LevelRuntime {
  private readonly levelRoot = new THREE.Group();
  private readonly kitGeos = new Map<string, THREE.BufferGeometry>();
  private exitFx: ExitFx | null = null;
  private exitActiveTarget = 0;
  private exitActiveBlend = 0;
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private readonly ownMeshes: THREE.Mesh[] = [];
  private time = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly textures: GameTextures,
    kitAsset: THREE.Object3D,
  ) {
    kitAsset.updateMatrixWorld(true);
    kitAsset.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Names survive glTF export as node/mesh names (Kit_*).
      const name = mesh.name || o.parent?.name || '';
      if ((KIT_KEYS as readonly string[]).includes(name)) {
        // Geometry is in local module space; node offsets used only to tidy the .blend are ignored.
        this.kitGeos.set(name, mesh.geometry);
      }
    });
    this.levelRoot.name = 'GeneratedLevel';
    this.scene.add(this.levelRoot);
  }

  get hasGeometry(): boolean {
    for (const k of KIT_KEYS) if (!this.kitGeos.has(k)) return false;
    return true;
  }

  clear(): void {
    for (const m of this.ownMeshes) {
      this.levelRoot.remove(m);
      if ((m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) {
        (m as THREE.InstancedMesh).dispose();
      }
    }
    this.ownMeshes.length = 0;
    // Remove exit FX group (children tracked in ownMeshes? it is separate).
    if (this.exitFx) {
      this.levelRoot.remove(this.exitFx.group);
      this.exitFx = null;
    }
    while (this.levelRoot.children.length) this.levelRoot.remove(this.levelRoot.children[0]);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.levelRoot);
  }

  private geo(name: KitKey): THREE.BufferGeometry {
    const g = this.kitGeos.get(name);
    if (!g) throw new Error(`Level kit geometry missing: ${name}`);
    return g;
  }

  private makeMaterials(plan: LevelPlan): KitMaterials {
    const t = plan.theme;
    const tex = this.textures;
    const stone = (colorHex: string, rough: number, metal: number, bump = 0.2): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        roughness: rough,
        metalness: metal,
        map: tex.stoneColor,
        roughnessMap: tex.stoneRough,
        bumpMap: tex.stoneRough,
        bumpScale: bump,
        envMapIntensity: 0.9,
      });
      this.disposables.push(m);
      return m;
    };
    const hdr = (colorHex: string, intensity: number, baseMul: number): THREE.MeshStandardMaterial => {
      const c = new THREE.Color(colorHex);
      const m = new THREE.MeshStandardMaterial({
        color: c.clone().multiplyScalar(baseMul),
        emissive: c.clone(),
        emissiveIntensity: intensity,
        roughness: 0.34,
        metalness: 0.0,
      });
      this.disposables.push(m);
      return m;
    };
    const metal = new THREE.MeshStandardMaterial({
      color: new THREE.Color(t.kit.metal),
      roughness: 0.36,
      metalness: 0.82,
      envMapIntensity: 1.45,
    });
    this.disposables.push(metal);
    return {
      floor: stone(t.kit.floor, 0.74, 0.12, 0.22),
      wall: stone(t.kit.wall, 0.8, 0.1, 0.26),
      cover: stone(t.kit.cover, 0.58, 0.28, 2.0 > 0 ? 0.16 : 0.16),
      metal,
      accent: hdr(t.kit.accent, 2.15, 0.14),
      cyan: hdr(t.kit.cyan, 1.95, 0.12),
      portal: hdr(t.kit.portal, 2.25, 0.14),
    };
  }

  private addInstanced(
    key: KitKey, material: THREE.Material,
    items: Array<{ x: number; z: number; rot?: number; scale?: number; y?: number }>,
    castShadow: boolean, receiveShadow: boolean,
  ): THREE.InstancedMesh | null {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(this.geo(key), material, items.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      _pos.set(it.x, it.y ?? 0, it.z);
      _quat.setFromAxisAngle(UP, it.rot ?? 0);
      const s = it.scale ?? 1;
      _scale.set(s, s, s);
      _m.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = false;
    this.levelRoot.add(mesh);
    this.ownMeshes.push(mesh);
    return mesh;
  }

  build(plan: LevelPlan): void {
    this.clear();
    this.time = 0;
    this.exitActiveTarget = 0;
    this.exitActiveBlend = 0;
    const M = this.makeMaterials(plan);

    // ---- floors (3 variants, instanced)
    const variants: Array<Array<{ x: number; z: number }>> = [[], [], []];
    for (const f of plan.floorTiles) variants[Math.max(0, Math.min(2, f.variant))].push({ x: f.x, z: f.z });
    this.addInstanced('Kit_FloorA', M.floor, variants[0], false, true);
    this.addInstanced('Kit_FloorB', M.floor, variants[1], false, true);
    this.addInstanced('Kit_FloorC', M.floor, variants[2], false, true);
    this.addInstanced('Kit_FloorInlay', M.accent, plan.inlays.map((i) => ({ x: i.x, z: i.z, rot: i.rot, scale: i.scale, y: 0.004 })), false, false);

    // ---- substructure: dark under-slab and floating rock base
    const w = plan.width * plan.cellSize;
    const h = plan.height * plan.cellSize;
    const subMat = new THREE.MeshStandardMaterial({ color: 0x05080e, roughness: 0.95, metalness: 0.1 });
    const rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(plan.theme.kit.wall).multiplyScalar(0.22), roughness: 0.95, metalness: 0.05, flatShading: true });
    const subGeo = new THREE.BoxGeometry(w + 0.6, 0.46, h + 0.6);
    const rockGeo = new THREE.CylinderGeometry(Math.hypot(w, h) * 0.56, Math.hypot(w, h) * 0.21, 7.5, 9, 2);
    // jitter the rock base rings for a chiselled low-poly silhouette
    {
      const pos = rockGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
        if (y > 3.6) continue;
        const n = Math.sin(x * 1.31 + y * 0.7 + z * 2.17) * 0.07;
        pos.setX(i, x * (1 + n)); pos.setZ(i, z * (1 - n * 0.8));
        pos.setY(i, y + Math.sin(x * 0.9 + z * 1.1) * 0.25);
      }
      rockGeo.computeVertexNormals();
    }
    this.disposables.push(subMat, rockMat, subGeo, rockGeo);
    const subMesh = new THREE.Mesh(subGeo, subMat);
    subMesh.position.set(0, -0.34, 0);
    subMesh.receiveShadow = false; subMesh.castShadow = false;
    const rockMesh = new THREE.Mesh(rockGeo, rockMat);
    rockMesh.position.set(0, -4.2, 0);
    rockMesh.rotation.y = 0.35;
    rockMesh.castShadow = false; rockMesh.receiveShadow = false;
    this.levelRoot.add(subMesh, rockMesh);
    this.ownMeshes.push(subMesh, rockMesh);

    // ---- masonry & accents
    this.addInstanced('Kit_Wall', M.wall, plan.walls, true, true);
    this.addInstanced('Kit_WallGlow', M.accent, plan.wallGlows, false, false);
    this.addInstanced('Kit_Post', M.metal, plan.posts, true, true);

    // ---- covers
    const lowCovers = plan.covers.filter((c) => c.type === 'low');
    const tallCovers = plan.covers.filter((c) => c.type === 'tall');
    this.addInstanced('Kit_CoverLow', M.cover, lowCovers, true, true);
    this.addInstanced('Kit_CoverAccent', M.accent, lowCovers, false, false);
    this.addInstanced('Kit_CoverTall', M.cover, tallCovers, true, true);
    this.addInstanced('Kit_CoverTallAccent', M.accent, tallCovers, false, false);

    // ---- props
    this.addInstanced('Kit_Crystal', M.accent, plan.crystals, true, false);
    this.addInstanced('Kit_Brazier', M.metal, plan.braziers, true, true);
    this.addInstanced('Kit_BrazierGlow', M.accent, plan.braziers, false, false);
    this.addInstanced('Kit_Rubble', M.wall, plan.rubble, false, true);

    // ---- start pad
    this.addInstanced('Kit_PadBase', M.metal, [{ x: plan.start.x, z: plan.start.z, y: 0.004 }], false, true);
    this.addInstanced('Kit_StartPad', M.cyan, [{ x: plan.start.x, z: plan.start.z, y: 0.004 }], false, false);

    // ---- exit pad, gateway frame and dynamic exit FX
    this.buildExit(plan, M);
  }

  private buildExit(plan: LevelPlan, M: KitMaterials): void {
    const ex = plan.exit;
    const themeColor = new THREE.Color(plan.theme.portalHex);
    // Pad base (shared metal)
    this.addInstanced('Kit_PadBase', M.metal, [{ x: ex.x, z: ex.z, y: 0.004 }], false, true);
    // Exit pad uses its own material so we can pulse its emissive intensity when active.
    const padMat = M.portal.clone();
    this.disposables.push(padMat);
    const pad = new THREE.Mesh(this.geo('Kit_ExitPad'), padMat);
    pad.position.set(ex.x, 0.004, ex.z);
    this.levelRoot.add(pad);
    this.ownMeshes.push(pad);
    // Gateway frame + glow
    this.addInstanced('Kit_GateFrame', M.metal, [{ x: ex.gateX, z: ex.gateZ, rot: ex.gateRot }], true, true);
    this.addInstanced('Kit_GateGlow', M.accent, [{ x: ex.gateX, z: ex.gateZ, rot: ex.gateRot }], false, false);

    // Group with additive portal FX at the exit pad
    const group = new THREE.Group();
    group.position.set(ex.x, 0, ex.z);

    const beamMat = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: { uColor: { value: themeColor.clone() }, uTime: { value: 0 }, uActive: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beamGeo = new THREE.CylinderGeometry(0.66, 0.92, 10.5, 18, 1, true);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 5.25;
    beam.renderOrder = 6;
    beam.frustumCulled = false;

    const ringGeoA = new THREE.RingGeometry(0.97, 1.1, 56);
    const ringGeoB = new THREE.RingGeometry(1.32, 1.39, 48);
    const innerGeo = new THREE.RingGeometry(0.42, 0.5, 36);
    const mkRingMat = () => {
      const m = new THREE.MeshBasicMaterial({
        color: themeColor.clone().multiplyScalar(1.8), transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      return m;
    };
    const ringMatA = mkRingMat();
    const ringMatB = mkRingMat();
    const innerMat = mkRingMat();
    const ringA = new THREE.Mesh(ringGeoA, ringMatA);
    ringA.rotation.x = -Math.PI / 2; ringA.position.y = 0.075;
    const ringB = new THREE.Mesh(ringGeoB, ringMatB);
    ringB.rotation.x = -Math.PI / 2; ringB.position.y = 0.082;
    const innerRing = new THREE.Mesh(innerGeo, innerMat);
    innerRing.rotation.x = -Math.PI / 2; innerRing.position.y = 0.07;
    ringA.renderOrder = 5; ringB.renderOrder = 5; innerRing.renderOrder = 5;

    const spriteMat = new THREE.SpriteMaterial({
      map: this.textures.glow, color: themeColor.clone(), transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.y = 1.15;
    sprite.scale.setScalar(3.2);
    sprite.renderOrder = 4;

    group.add(beam, ringA, ringB, innerRing, sprite);
    this.levelRoot.add(group);
    this.disposables.push(beamMat, ringMatA, ringMatB, innerMat, spriteMat, beamGeo, ringGeoA, ringGeoB, innerGeo);
    this.exitFx = { group, beam, padMat, ringA, ringB, innerRing, sprite, color: themeColor };
  }

  setExitActive(active: boolean): void {
    this.exitActiveTarget = active ? 1 : 0;
  }

  get exitActive(): boolean {
    return this.exitActiveTarget > 0.5;
  }

  update(dt: number): void {
    this.time += dt;
    const fx = this.exitFx;
    if (!fx) return;
    this.exitActiveBlend += (this.exitActiveTarget - this.exitActiveBlend) * (1 - Math.exp(-3.4 * dt));
    const a = Math.max(0, Math.min(1, this.exitActiveBlend));
    const t = this.time;
    (fx.beam.material.uniforms.uTime as THREE.IUniform).value = t;
    (fx.beam.material.uniforms.uActive as THREE.IUniform).value = a;
    fx.beam.rotation.y = t * 0.35;
    const pulse = 0.85 + 0.15 * Math.sin(t * (2.4 + a * 3.5));
    fx.padMat.emissiveIntensity = 0.75 + a * 2.6 * pulse;
    fx.padMat.color.setRGB(0.1 + a * 0.15, 0.08 + a * 0.1, 0.1 + a * 0.12);
    const baseScale = 1 + a * 0.06 * Math.sin(t * 3.0);
    fx.ringA.scale.setScalar(baseScale * (0.92 + a * 0.08));
    fx.ringA.rotation.z = t * (0.35 + a * 0.5);
    fx.ringB.scale.setScalar((1.2 - a * 0.35) * (0.98 + 0.03 * Math.sin(t * 4.0)));
    fx.ringB.rotation.z = -t * (0.5 + a * 0.6);
    fx.innerRing.rotation.z = t * (0.8 + a * 2.0);
    fx.ringA.material.opacity = 0.3 + a * 0.55 * pulse;
    fx.ringB.material.opacity = 0.16 + a * 0.5 * pulse;
    fx.innerRing.material.opacity = 0.25 + a * 0.5;
    fx.sprite.material.opacity = 0.22 + a * 0.6 * pulse;
    fx.sprite.scale.setScalar((2.4 + a * 2.2) * pulse);
  }
}
