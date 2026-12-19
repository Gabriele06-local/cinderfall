import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ARENA, COLORS } from './config';
import type { QualityMode } from './config';
import type { LoadedAssets } from './assets';
import { THEMES } from './level/themes';
import type { GlowPalette, RGB, ThemeDef } from './level/themes';

function rgb3(c: RGB): THREE.Vector3 {
  return new THREE.Vector3(c[0], c[1], c[2]);
}

function skyUniformsFromTheme(theme: ThemeDef): Record<string, THREE.IUniform> {
  return {
    uTime: { value: 0 },
    uSkyTop: { value: rgb3(theme.sky.top) },
    uSkyMid: { value: rgb3(theme.sky.mid) },
    uSkyHor: { value: rgb3(theme.sky.hor) },
    uGlowA: { value: rgb3(theme.sky.glowA) },
    uGlowB: { value: rgb3(theme.sky.glowB) },
    uGlowC: { value: rgb3(theme.sky.glowC) },
    uCoolCol: { value: rgb3(theme.sky.cool) },
    uNebA: { value: rgb3(theme.sky.nebA) },
    uNebB: { value: rgb3(theme.sky.nebB) },
    uNebC: { value: rgb3(theme.sky.nebC) },
    uAuroraA: { value: rgb3(theme.sky.auroraA) },
    uAuroraB: { value: rgb3(theme.sky.auroraB) },
    uAbyssA: { value: rgb3(theme.sky.abyssA) },
    uAbyssB: { value: rgb3(theme.sky.abyssB) },
    uHeat: { value: rgb3(theme.sky.heat) },
    uNebStrength: { value: theme.sky.nebulaStrength },
    uAuroraStrength: { value: theme.sky.auroraStrength },
  };
}

const ARENA_THEME = THEMES[0];
const MAX_ACCENTS = 4;

interface AccentSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  scale: number;
  phase: number;
}

export interface QualitySettings {
  mode: QualityMode;
  shadowMap: number;
  shadows: boolean;
  bloom: boolean;
  lowPower: boolean;
  brazierLights?: number;
}

interface Shard {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
  rotSpeed: number;
}

interface Island {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
  drift: number;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHor;
uniform vec3 uGlowA;
uniform vec3 uGlowB;
uniform vec3 uGlowC;
uniform vec3 uCoolCol;
uniform vec3 uNebA;
uniform vec3 uNebB;
uniform vec3 uNebC;
uniform vec3 uAuroraA;
uniform vec3 uAuroraB;
uniform vec3 uAbyssA;
uniform vec3 uAbyssB;
uniform vec3 uHeat;
uniform float uNebStrength;
uniform float uAuroraStrength;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + 17.1;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  vec3 col = mix(uSkyHor, uSkyMid, smoothstep(-0.03, 0.24, h));
  col = mix(col, uSkyTop, smoothstep(0.16, 0.8, h));

  // Wandering sun/moon glow low on the horizon (same bearing as the main planet).
  vec3 sunDir = normalize(vec3(-0.56, 0.075, -0.82));
  float sd = max(dot(d, sunDir), 0.0);
  float hMask = smoothstep(-0.1, 0.18, h);
  col += uGlowA * pow(sd, 7.0) * 0.1 * hMask;
  col += uGlowB * pow(sd, 30.0) * 0.12;
  col += uGlowC * pow(sd, 220.0) * 0.65;

  // Secondary coloured glow on the opposite side.
  vec3 coolDir = normalize(vec3(0.74, 0.14, 0.62));
  float cd = max(dot(d, coolDir), 0.0);
  col += uCoolCol * pow(cd, 3.5) * 0.3 * smoothstep(-0.05, 0.3, h);

  // Painted nebula strata.
  float ang = atan(d.z, d.x);
  vec2 uv = vec2(ang * 1.35, h * 2.5);
  float n1 = fbm(uv * 1.55 + vec2(uTime * 0.003, 0.0));
  float n2 = fbm(uv * 3.1 - vec2(uTime * 0.005, 1.7));
  float n3 = fbm(uv * 5.2 + vec2(3.1, uTime * 0.004));
  float bandMask = smoothstep(0.44, 0.82, n1 + n2 * 0.32) * smoothstep(-0.04, 0.22, h) * smoothstep(0.98, 0.24, h);
  vec3 neb = mix(uNebA, uNebB, smoothstep(0.3, 0.75, n2));
  neb = mix(neb, uNebC, smoothstep(0.55, 0.95, n3) * 0.5);
  col += neb * bandMask * 0.52 * uNebStrength;

  // High aurora ribbons.
  float ribbon = exp(-abs(h - 0.34 - 0.085 * sin(ang * 3.0 + 1.7) - 0.04 * sin(ang * 7.0 - 0.6)) * 17.0);
  float curtain = 0.5 + 0.5 * vnoise(vec2(ang * 16.0 + uTime * 0.06, h * 46.0));
  float auroraMask = smoothstep(0.15, 0.85, sin(ang * 2.0 + 0.9 + uTime * 0.01) * 0.5 + 0.5);
  col += uAuroraA * ribbon * curtain * auroraMask * 0.46 * uAuroraStrength;
  col += uAuroraB * ribbon * 0.15 * uAuroraStrength;

  // The abyss below the floating arena: ember heat and deep blue cloud sea.
  float below = smoothstep(0.035, -0.42, h);
  float depthScale = 1.0 / (0.32 + abs(h));
  float clouds = fbm(d.xz * 3.6 * depthScale + vec2(uTime * 0.012, -uTime * 0.008));
  float cloudsFine = fbm(d.xz * 7.5 * depthScale + vec2(-uTime * 0.02, 5.0));
  vec3 abyss = mix(uAbyssA, uAbyssB, clouds);
  float glowBand = exp(-abs(h + 0.105) * 7.5);
  float heatMask = 0.55 + 0.45 * smoothstep(0.35, 0.78, cloudsFine);
  abyss += uHeat * glowBand * 0.36 * heatMask;
  abyss += uAbyssA * 2.2 * smoothstep(0.55, 0.9, clouds) * 0.2;
  col = mix(col, abyss, below);

  // Subtle dithering to avoid banding on 8-bit displays.
  float dither = (hash21(gl_FragCoord.xy * 0.7 + uTime) - 0.5) / 255.0;
  col += dither;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  float twinkle = 0.72 + 0.28 * sin(uTime * (1.2 + fract(aPhase) * 1.8) + aPhase * 17.0);
  vAlpha = twinkle;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPixelRatio * (0.8 + 0.35 * twinkle);
}
`;

const STAR_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float core = smoothstep(0.5, 0.0, d);
  float glare = pow(core, 4.0);
  gl_FragColor = vec4(vColor * (glare * 1.8 + core * 0.55), (core * 0.85 + glare * 0.15) * vAlpha);
}
`;

const PORTAL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PORTAL_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uIntensity;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  // arch shape: ellipse clipped at the bottom by the floor
  p.x *= 0.94;
  float r = length(p * vec2(1.0, 1.06));
  float ang = atan(p.y, p.x);
  float swirl = ang + r * 3.2 - uTime * (0.55 + 0.25 * (1.0 - r));
  vec2 q = vec2(cos(swirl), sin(swirl)) * r * 2.6;
  float n = fbm(q + vec2(uTime * 0.25, -uTime * 0.18));
  float n2 = fbm(q * 2.1 - vec2(uTime * 0.35, 0.0) + 4.0);
  float veins = smoothstep(0.42, 0.8, n + n2 * 0.35);
  float rim = smoothstep(1.02, 0.93, r) * smoothstep(0.6, 0.94, r);
  float edge = smoothstep(0.985, 0.9, r);
  float centerMask = smoothstep(0.98, 0.76, r);
  float flicker = 0.86 + 0.14 * sin(uTime * 5.0 + ang * 3.0);
  vec3 col = mix(uColorB, uColorA, smoothstep(0.25, 0.82, veins + (1.0 - r) * 0.3));
  col *= 0.38 + veins * 1.25 + rim * 1.5;
  col += uColorA * rim * 0.85;
  col += vec3(1.0, 0.86, 0.72) * pow(veins, 3.0) * 0.35 * (1.0 - r);
  // darker eye at the core
  col *= 0.55 + 0.45 * smoothstep(0.06, 0.55, r);
  float alpha = edge * centerMask * (0.42 + rim * 0.55 + veins * 0.3) * flicker * uIntensity;
  gl_FragColor = vec4(col * (1.2 + 0.9 * uIntensity), alpha);
}
`;

const PLANET_VERT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vLocal = normalize(position);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PLANET_FRAG = /* glsl */ `
precision highp float;
uniform float uSeed;
uniform float uBandScale;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uAtmo;
uniform vec3 uLightDir;
varying vec3 vLocal;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.1 + 9.3; a *= 0.5; }
  return v;
}
void main() {
  vec3 p = normalize(vLocal);
  vec3 n = normalize(vWorldNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float warp = fbm(vec2(p.x * 2.2 + uSeed, p.z * 2.2 - uSeed)) - 0.5;
  float y = p.y + warp * 0.14;
  float bands = sin(y * uBandScale + uSeed * 3.0) * 0.5 + 0.5;
  float bands2 = sin(y * uBandScale * 2.35 + 1.7 + uSeed) * 0.5 + 0.5;
  float detail = fbm(vec2(p.x * 5.0 + bands * 1.7, p.y * 9.0 + uSeed));
  vec3 base = mix(uColA, uColB, smoothstep(0.25, 0.75, bands));
  base = mix(base, uColC, smoothstep(0.55, 0.95, bands2 * detail + 0.15));
  base *= 0.82 + detail * 0.36;
  // Great storm eye
  float storm = smoothstep(0.19, 0.03, length(vec2(p.x - 0.42, (p.y + 0.18) * 1.9)));
  base = mix(base, uColC * 1.25, storm * 0.55);

  float diff = max(dot(n, normalize(uLightDir)), 0.0);
  float lightWrap = smoothstep(-0.12, 0.65, dot(n, normalize(uLightDir)));
  vec3 col = base * (0.04 + lightWrap * 0.96);
  // soft terminator scatter
  float term = exp(-pow((dot(n, normalize(uLightDir)) - 0.02) * 5.0, 2.0));
  col += uColC * term * 0.08;
  // atmosphere rim
  float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.2);
  float rimLight = 0.25 + 0.75 * lightWrap;
  col += uAtmo * fres * rimLight * 0.95;
  gl_FragColor = vec4(col, 1.0);
}
`;

const RING_VERT = /* glsl */ `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uInner;
uniform float uOuter;
varying vec2 vLocal;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  float r = length(vLocal);
  float t = (r - uInner) / (uOuter - uInner);
  float bands = 0.45 + 0.55 * sin(t * 92.0 + sin(t * 23.0) * 3.0) * 0.5 + 0.25 * hash(floor(t * 140.0));
  float gaps = 1.0 - smoothstep(0.21, 0.25, t) * (1.0 - smoothstep(0.3, 0.34, t)) * 0.85;
  float fine = 0.72 + 0.28 * sin(t * 410.0) * 0.5 + 0.34 * sin(t * 64.0 + 2.0) * 0.5;
  float inner = smoothstep(0.0, 0.08, t);
  float outer = 1.0 - smoothstep(0.86, 1.0, t);
  float alpha = inner * outer * clamp(bands * fine * gaps, 0.0, 1.0) * 0.74;
  vec3 col = mix(uColA, uColB, t * 0.7 + 0.15 * sin(t * 50.0));
  gl_FragColor = vec4(col * 0.9, alpha);
}
`;

function makeGlowTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.7)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly brazierPoints: THREE.Vector3[] = [
    new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
  ];
  accentPalette: GlowPalette = 'ember';
  activeAccentCount = 4;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly brazierLights: THREE.PointLight[] = [];
  private readonly brazierSprites: { inner: THREE.Sprite; outer: THREE.Sprite; phase: number }[] = [];
  private readonly accentSlots: AccentSlot[] = [];
  private readonly shards: Shard[] = [];
  private readonly islands: Island[] = [];
  private readonly portals: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly starMat: THREE.ShaderMaterial;
  private readonly starPoints: THREE.Points;
  private readonly planetPivot: THREE.Group;
  private readonly planetMat: THREE.ShaderMaterial;
  private readonly ringMat: THREE.ShaderMaterial;
  private readonly moonMat: THREE.ShaderMaterial;
  private readonly portalBoost = { value: 0 };
  private readonly glowTex: THREE.CanvasTexture;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private motePositions!: Float32Array;
  private moteVelocity!: Float32Array;
  private readonly portalBaseIntensity = 0.82;
  private readonly arenaGroup: THREE.Group;
  private readonly arenaAccentSources: Array<{ x: number; z: number }> = [];
  private readonly brazierLightCount: number;
  private envTexture: THREE.Texture | null = null;
  private shadowSizeSet = 0;
  private time = 0;
  private inLevelEnvironment = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    assets: LoadedAssets,
    quality: QualitySettings,
  ) {
    this.scene.fog = new THREE.FogExp2(ARENA_THEME.fog.color, ARENA_THEME.fog.density);
    this.glowTex = makeGlowTexture();
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: skyUniformsFromTheme(ARENA_THEME),
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(420, 40, 24), this.skyMat);
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -20;
    this.scene.add(skyDome);

    // Stars
    const starCount = quality.lowPower ? 900 : 1600;
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(starCount * 3);
    const ss = new Float32Array(starCount);
    const sph = new Float32Array(starCount);
    const sc = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const rad = 360;
      sp[i * 3] = Math.cos(a) * r * rad;
      sp[i * 3 + 1] = u * rad;
      sp[i * 3 + 2] = Math.sin(a) * r * rad;
      const big = Math.random();
      ss[i] = big > 0.965 ? 3.2 + Math.random() * 1.8 : 1.0 + Math.random() * 1.5;
      sph[i] = Math.random() * 6.28;
      const warm = Math.random() > 0.8;
      const bright = 0.65 + Math.random() * 0.35;
      sc[i * 3] = bright * (warm ? 1.0 : 0.72);
      sc[i * 3 + 1] = bright * (warm ? 0.82 : 0.86);
      sc[i * 3 + 2] = bright * (warm ? 0.66 : 1.0);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(sc, 3));
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.starPoints.frustumCulled = false;
    this.starPoints.renderOrder = -15;
    this.scene.add(this.starPoints);

    // Giant ringed planet + moon
    this.planetPivot = new THREE.Group();
    this.planetPivot.position.set(-72, 54, -148);
    this.planetPivot.rotation.set(0.46, 0.0, -0.34);
    const planetGeo = new THREE.SphereGeometry(28, 48, 32);
    this.planetMat = new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: {
        uSeed: { value: 1.7 },
        uBandScale: { value: 23.0 },
        uColA: { value: new THREE.Color(ARENA_THEME.planet.colA) },
        uColB: { value: new THREE.Color(ARENA_THEME.planet.colB) },
        uColC: { value: new THREE.Color(ARENA_THEME.planet.colC) },
        uAtmo: { value: new THREE.Color(ARENA_THEME.planet.atmo) },
        uLightDir: { value: new THREE.Vector3(-0.62, 0.28, 0.6).normalize() },
      },
      fog: false,
    });
    const planet = new THREE.Mesh(planetGeo, this.planetMat);
    planet.renderOrder = -12;
    this.planetPivot.add(planet);
    const ringGeo = new THREE.RingGeometry(35, 60, 128, 1);
    this.ringMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      uniforms: {
        uColA: { value: new THREE.Color(ARENA_THEME.planet.ringA) },
        uColB: { value: new THREE.Color(ARENA_THEME.planet.ringB) },
        uInner: { value: 35 },
        uOuter: { value: 60 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0, 0);
    ring.renderOrder = -11;
    this.planetPivot.add(ring);
    this.scene.add(this.planetPivot);

    // Small moon
    this.moonMat = new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: {
        uSeed: { value: 4.2 },
        uBandScale: { value: 7.0 },
        uColA: { value: new THREE.Color(0x1a2d5c) },
        uColB: { value: new THREE.Color(0x3e6ea8) },
        uColC: { value: new THREE.Color(0xa5d8ff) },
        uAtmo: { value: new THREE.Color(0x77e6ff) },
        uLightDir: { value: new THREE.Vector3(-0.62, 0.28, 0.6).normalize() },
      },
      fog: false,
    });
    const moon = new THREE.Mesh(new THREE.SphereGeometry(7.5, 28, 18), this.moonMat);
    moon.position.set(78, 44, -126);
    moon.renderOrder = -12;
    this.scene.add(moon);

    // Environment reflections (subtle, keeps metals alive in a dark scene)
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      this.envTexture = pmrem.fromScene(envScene, 0.04).texture;
      this.scene.environment = this.envTexture;
      this.scene.environmentIntensity = 0.34;
      envScene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
      pmrem.dispose();
    } catch {
      /* environment map is a progressive enhancement */
    }

    // Lights
    this.hemi = new THREE.HemisphereLight(ARENA_THEME.lights.hemiSky, ARENA_THEME.lights.hemiGround, ARENA_THEME.lights.hemiIntensity);
    this.scene.add(this.hemi);
    this.keyLight = new THREE.DirectionalLight(ARENA_THEME.lights.key, ARENA_THEME.lights.keyIntensity);
    this.keyLight.position.set(-24, 34, 20);
    this.keyLight.target.position.set(0, 0, 0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.normalBias = 0.035;
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 95;
    this.keyLight.shadow.camera.left = -26;
    this.keyLight.shadow.camera.right = 26;
    this.keyLight.shadow.camera.top = 26;
    this.keyLight.shadow.camera.bottom = -26;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);
    this.fillLight = new THREE.DirectionalLight(ARENA_THEME.lights.fill, ARENA_THEME.lights.fillIntensity);
    this.fillLight.position.set(26, 16, -20);
    this.scene.add(this.fillLight);
    this.rimLight = new THREE.DirectionalLight(ARENA_THEME.lights.rim, ARENA_THEME.lights.rimIntensity);
    this.rimLight.position.set(6, 11, -28);
    this.scene.add(this.rimLight);

    // Arena
    const arena = assets.arena;
    this.arenaGroup = arena;
    this.setupArena(arena);
    this.scene.add(arena);
    this.brazierLightCount = quality.brazierLights ?? (quality.lowPower ? 2 : 4);
    this.setupAccentSystem();

    // Sky islands
    const sky = assets.sky;
    const skyChildren = [...sky.children];
    skyChildren.forEach((child, i) => {
      const baseY = child.position.y;
      this.islands.push({ obj: child, baseY, phase: i * 1.37, drift: 0.07 + (i % 3) * 0.025 });
    });
    this.scene.add(sky);

    // Ambient flying embers / dust motes
    const moteCount = quality.lowPower ? 70 : 130;
    const moteGeo = new THREE.BufferGeometry();
    this.motePositions = new Float32Array(moteCount * 3);
    this.moteVelocity = new Float32Array(moteCount * 3);
    const moteColors = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * 22;
      this.motePositions[i * 3] = Math.cos(a) * r;
      this.motePositions[i * 3 + 1] = 0.4 + Math.random() * 7.5;
      this.motePositions[i * 3 + 2] = Math.sin(a) * r;
      this.moteVelocity[i * 3] = (Math.random() - 0.5) * 0.35;
      this.moteVelocity[i * 3 + 1] = 0.16 + Math.random() * 0.42;
      this.moteVelocity[i * 3 + 2] = (Math.random() - 0.5) * 0.35;
      const cyan = Math.random() > 0.78;
      const c = new THREE.Color(cyan ? 0x5fdcff : 0xff8a3a);
      moteColors[i * 3] = c.r;
      moteColors[i * 3 + 1] = c.g;
      moteColors[i * 3 + 2] = c.b;
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
    this.moteMatRef = new THREE.PointsMaterial({
      size: 0.16,
      map: this.glowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true,
      fog: false,
    });
    this.motes = new THREE.Points(moteGeo, this.moteMatRef);
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);

    this.applyQuality(quality);
    this.setAccentPoints(this.arenaAccentSources.map((b) => ({ x: b.x, y: 1.84, z: b.z })), null);
  }

  private setupArena(arena: THREE.Group): void {
    arena.updateMatrixWorld(true);
    arena.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const n = mesh.name;
      if (n.startsWith('Arena_FloorTiles')) {
        mesh.receiveShadow = true;
        mesh.castShadow = false;
      } else if (n.startsWith('Arena_Cliff')) {
        mesh.receiveShadow = false;
        mesh.castShadow = false;
      } else if (n.startsWith('Arena_FloorGlow') || n.startsWith('Arena_FloorTrim')) {
        mesh.receiveShadow = true;
        mesh.castShadow = false;
      } else if (n.startsWith('ObeliskShard')) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      } else {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    // Obelisk crown shards
    for (let i = 1; i <= 4; i++) {
      const shard = arena.getObjectByName(`ObeliskShard_${i}`);
      if (shard) {
        this.shards.push({ obj: shard, baseY: shard.position.y, phase: i * 1.7, rotSpeed: 0.42 + i * 0.09 });
      }
    }

    // Arena brazier anchors for the accent light / fire system
    ARENA.obstacles.filter((c) => c.type === 'brazier').forEach((c) => {
      this.arenaAccentSources.push({ x: c.x, z: c.z });
    });

    // Gates: animated rift portals placed inside each arch
    for (let i = 0; i < 4; i++) {
      const a = ARENA.gateAnglesBlender[i];
      const pos = new THREE.Vector3(Math.cos(a) * 22.08, 2.34, -Math.sin(a) * 22.08);
      const mat = new THREE.ShaderMaterial({
        vertexShader: PORTAL_VERT,
        fragmentShader: PORTAL_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: this.portalBaseIntensity },
          uColorA: { value: new THREE.Color(COLORS.portal) },
          uColorB: { value: new THREE.Color(0x7a35d8) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      const portal = new THREE.Mesh(new THREE.PlaneGeometry(4.32, 4.18), mat);
      portal.position.copy(pos);
      portal.lookAt(0, 2.34, 0);
      portal.renderOrder = 4;
      this.scene.add(portal);
      this.portals.push(portal);
    }
  }

  private setupAccentSystem(): void {
    for (let i = 0; i < MAX_ACCENTS; i++) {
      const matOuter = new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xff6a22, blending: THREE.AdditiveBlending,
        transparent: true, opacity: 0, depthWrite: false, fog: false,
      });
      const outer = new THREE.Sprite(matOuter);
      outer.scale.setScalar(3.4);
      outer.visible = false;
      const matInner = new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xffd38a, blending: THREE.AdditiveBlending,
        transparent: true, opacity: 0, depthWrite: false, fog: false,
      });
      const inner = new THREE.Sprite(matInner);
      inner.scale.setScalar(1.15);
      inner.visible = false;
      outer.renderOrder = 2;
      inner.renderOrder = 3;
      this.scene.add(outer, inner);
      this.brazierSprites.push({ inner, outer, phase: i * 1.9 + 0.4 });
      this.accentSlots.push({ active: false, x: 0, y: 0, z: 0, scale: 1, phase: i * 1.9 + 0.4 });
      if (i < this.brazierLightCount) {
        const pl = new THREE.PointLight(0xff6e28, 0, 15, 2);
        pl.position.set(0, 2.4, 0);
        this.scene.add(pl);
        this.brazierLights.push(pl);
      }
    }
  }

  /** Places the flame/energy emitters (fire particles, glow sprites, flickering point lights). */
  setAccentPoints(points: Array<{ x: number; y: number; z: number }>, theme: ThemeDef | null): void {
    const count = Math.min(MAX_ACCENTS, points.length);
    this.activeAccentCount = count;
    this.accentPalette = theme ? theme.glowPalette : 'ember';
    const outerColor = new THREE.Color(theme ? theme.accentHex : '#ff6a22');
    const coreColor = new THREE.Color(theme ? theme.accentHex : '#ffd38a').lerp(new THREE.Color(0xffffff), 0.45);
    const lightColor = new THREE.Color(theme ? theme.accentHex : '#ff6e28');
    for (let i = 0; i < MAX_ACCENTS; i++) {
      const slot = this.accentSlots[i];
      const spr = this.brazierSprites[i];
      const active = i < count;
      slot.active = active;
      if (active) {
        const p = points[i];
        slot.x = p.x; slot.y = p.y; slot.z = p.z;
        slot.scale = this.inLevelEnvironment ? 1.0 : 1.0;
        this.brazierPoints[i].set(p.x, p.y, p.z);
        spr.outer.visible = true;
        spr.inner.visible = true;
        spr.outer.material.color.copy(outerColor);
        spr.inner.material.color.copy(coreColor);
        spr.outer.position.set(p.x, p.y - 0.04, p.z);
        spr.inner.position.set(p.x, p.y - 0.13, p.z);
      } else {
        spr.outer.visible = false;
        spr.inner.visible = false;
        this.brazierPoints[i].set(0, -100, 0);
      }
    }
    for (let i = 0; i < this.brazierLights.length; i++) {
      const light = this.brazierLights[i];
      light.color.copy(lightColor);
      if (i < count) {
        const p = points[i];
        light.position.set(p.x, p.y + 0.55, p.z);
        light.distance = 15;
      }
    }
  }

  /** Switches between the circular Arena (theme = null) and procedural level themes. */
  setEnvironment(theme: ThemeDef | null, shadowExtent = 26): void {
    const t = theme ?? ARENA_THEME;
    this.inLevelEnvironment = theme !== null;
    this.arenaGroup.visible = !theme;
    for (const p of this.portals) p.visible = !theme;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.setHex(t.fog.color);
    fog.density = t.fog.density;
    const sky = skyUniformsFromTheme(t);
    for (const k of Object.keys(sky)) {
      if (k === 'uTime') continue;
      const cur = this.skyMat.uniforms[k].value;
      const next = sky[k].value;
      if (cur && (cur as THREE.Vector3).isVector3) (cur as THREE.Vector3).copy(next as THREE.Vector3);
      else this.skyMat.uniforms[k].value = next;
    }
    this.planetMat.uniforms.uColA.value.setHex(t.planet.colA);
    this.planetMat.uniforms.uColB.value.setHex(t.planet.colB);
    this.planetMat.uniforms.uColC.value.setHex(t.planet.colC);
    this.planetMat.uniforms.uAtmo.value.setHex(t.planet.atmo);
    this.ringMat.uniforms.uColA.value.setHex(t.planet.ringA);
    this.ringMat.uniforms.uColB.value.setHex(t.planet.ringB);
    if (theme) {
      this.moonMat.uniforms.uColA.value.setHex(t.planet.colB).multiplyScalar(0.5);
      this.moonMat.uniforms.uColB.value.setHex(t.planet.colB).lerp(new THREE.Color(t.planet.colC), 0.35);
      this.moonMat.uniforms.uColC.value.setHex(t.planet.colC);
      this.moonMat.uniforms.uAtmo.value.setHex(t.planet.atmo);
    } else {
      this.moonMat.uniforms.uColA.value.setHex(0x1a2d5c);
      this.moonMat.uniforms.uColB.value.setHex(0x3e6ea8);
      this.moonMat.uniforms.uColC.value.setHex(0xa5d8ff);
      this.moonMat.uniforms.uAtmo.value.setHex(0x77e6ff);
    }
    this.hemi.color.setHex(t.lights.hemiSky);
    this.hemi.groundColor.setHex(t.lights.hemiGround);
    this.hemi.intensity = t.lights.hemiIntensity;
    this.keyLight.color.setHex(t.lights.key);
    this.keyLight.intensity = t.lights.keyIntensity;
    this.fillLight.color.setHex(t.lights.fill);
    this.fillLight.intensity = t.lights.fillIntensity;
    this.rimLight.color.setHex(t.lights.rim);
    this.rimLight.intensity = t.lights.rimIntensity;
    this.moteMatRef.color.setHex(theme ? t.motes : 0xffffff);
    const sc = this.keyLight.shadow.camera;
    sc.left = -shadowExtent; sc.right = shadowExtent; sc.top = shadowExtent; sc.bottom = -shadowExtent;
    sc.updateProjectionMatrix();
    if (!theme) {
      this.setAccentPoints(this.arenaAccentSources.map((b) => ({ x: b.x, y: 1.84, z: b.z })), null);
    }
  }

  private readonly moteMatRef: THREE.PointsMaterial;

  pulsePortals(amount = 1): void {
    this.portalBoost.value = Math.max(this.portalBoost.value, amount);
  }

  applyQuality(q: QualitySettings, pixelRatio?: number): void {
    const size = q.shadowMap;
    if (size !== this.shadowSizeSet) {
      this.shadowSizeSet = size;
      this.keyLight.castShadow = q.shadows;
      this.keyLight.shadow.mapSize.set(size, size);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
      this.keyLight.shadow.needsUpdate = true;
    } else {
      this.keyLight.castShadow = q.shadows;
    }
    if (pixelRatio) this.starMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.skyMat.uniforms.uTime.value = t;
    this.starMat.uniforms.uTime.value = t;

    // floating obelisk shards
    for (const s of this.shards) {
      s.obj.position.y = s.baseY + Math.sin(t * 1.35 + s.phase) * 0.2;
      s.obj.rotation.y += dt * s.rotSpeed;
    }
    // islands drift
    for (const isl of this.islands) {
      isl.obj.position.y = isl.baseY + Math.sin(t * isl.drift + isl.phase) * 0.55;
      isl.obj.rotation.y = Math.sin(t * 0.035 + isl.phase) * 0.035;
    }
    // portals
    this.portalBoost.value = Math.max(0, this.portalBoost.value - dt * 0.45);
    const intensity = this.portalBaseIntensity + this.portalBoost.value * 0.95 + Math.sin(t * 1.7) * 0.05;
    for (const p of this.portals) {
      p.material.uniforms.uTime.value = t;
      p.material.uniforms.uIntensity.value = intensity;
    }
    // accent fire: point lights + additive sprites
    const lights = this.brazierLights;
    for (let i = 0; i < lights.length; i++) {
      const slot = this.accentSlots[i];
      const f = 0.82 + 0.12 * Math.sin(t * 11.0 + i * 2.3) + 0.08 * Math.sin(t * 17.3 + i * 1.1);
      lights[i].intensity = slot.active ? 42 * slot.scale * f : 0;
    }
    for (let i = 0; i < this.brazierSprites.length; i++) {
      const b = this.brazierSprites[i];
      const slot = this.accentSlots[i];
      if (!slot.active) continue;
      const f = 0.88 + 0.1 * Math.sin(t * 9.0 + b.phase) + 0.06 * Math.sin(t * 15.7 + b.phase * 2.0);
      b.outer.position.set(slot.x, slot.y - 0.04, slot.z);
      b.inner.position.set(slot.x, slot.y - 0.13, slot.z);
      b.outer.scale.setScalar(3.25 * slot.scale * f);
      b.outer.material.opacity = 0.66 * f;
      b.outer.material.rotation = Math.sin(t * 1.3 + b.phase) * 0.2;
      b.inner.scale.setScalar((1.05 + 0.22 * Math.sin(t * 12.3 + b.phase)) * slot.scale);
    }
    // ambient embers
    const pos = this.motePositions;
    const vel = this.moteVelocity;
    const n = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      pos[i3] += (vel[i3] + Math.sin(t * 0.4 + i) * 0.12) * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += (vel[i3 + 2] + Math.cos(t * 0.35 + i * 1.3) * 0.12) * dt;
      if (pos[i3 + 1] > 8.6) {
        pos[i3 + 1] = 0.2;
        const a = Math.random() * Math.PI * 2;
        const r = 3 + Math.random() * 22;
        pos[i3] = Math.cos(a) * r;
        pos[i3 + 2] = Math.sin(a) * r;
      }
      const rad = Math.hypot(pos[i3], pos[i3 + 2]);
      if (rad > 27) {
        pos[i3] *= 0.96;
        pos[i3 + 2] *= 0.96;
      }
    }
    (this.motes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // planet very slow orbital drift
    this.planetPivot.rotation.y = Math.sin(t * 0.02) * 0.02;
  }

  setTimeScale(_scale: number): void {
    /* reserved for future slow-motion hooks */
  }
}
