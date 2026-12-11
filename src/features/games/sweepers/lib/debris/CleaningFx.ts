// Takarítási effektek (közepes minőségtől): kefepor, vízpermet-kúp, a talajra hulló cseppek, nedves
// nyom és felszedési szikrák. Két rajzolás: egy pool-os Points (≤ MAX_FX részecske, CPU-n ballisztikus
// mozgás) és egy példányosított nedvesnyom-réteg (≤ MAX_TRAIL folt, gyűrűpuffer).
import * as THREE from 'three';

export const MAX_FX = 768;
export const MAX_TRAIL = 192;
export const CLEANING_FX_DRAW_CALLS = 2;
/** Seconds a wet patch takes to dry. */
const TRAIL_DRY_S = 25;
const GRAVITY = 9.8;

type Ground = (x: number, z: number) => number;

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const enum Kind {
  Dust,
  Drop,
  Spark
}

const COLORS: Readonly<Record<Kind, readonly [number, number, number]>> = {
  [Kind.Dust]: [0.62, 0.56, 0.47],
  [Kind.Drop]: [0.78, 0.86, 0.95],
  [Kind.Spark]: [1.0, 0.86, 0.5]
};

const FX_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 color;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, aSize * uScale / max(0.1, -mv.z));
  vAlpha = aAlpha;
  vColor = color;
}`;

const FX_FRAGMENT = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor, (1.0 - smoothstep(0.3, 1.0, r)) * vAlpha);
}`;

const TRAIL_VERTEX = /* glsl */ `
attribute float aBorn;
uniform float uTime;
varying float vAlpha;
varying vec2 vUv;
void main() {
  vUv = uv;
  vAlpha = clamp(1.0 - (uTime - aBorn) / ${TRAIL_DRY_S.toFixed(1)}, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const TRAIL_FRAGMENT = /* glsl */ `
varying float vAlpha;
varying vec2 vUv;
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float edge = 1.0 - smoothstep(0.55, 1.0, max(abs(c.x), abs(c.y) * 0.6));
  gl_FragColor = vec4(0.03, 0.035, 0.04, 0.32 * vAlpha * edge);
}`;

/** Pooled cleaning particles + wet trail. */
export class CleaningFx {
  readonly root = new THREE.Group();
  readonly #ground: Ground;
  readonly #geo = new THREE.BufferGeometry();
  readonly #pos = new Float32Array(MAX_FX * 3);
  readonly #col = new Float32Array(MAX_FX * 3);
  readonly #size = new Float32Array(MAX_FX);
  readonly #alpha = new Float32Array(MAX_FX);
  /** Per particle: vx, vy, vz, age, life, kind, base size. */
  readonly #sim = new Float32Array(MAX_FX * 7);
  readonly #trail: THREE.InstancedMesh;
  readonly #born: THREE.InstancedBufferAttribute;
  readonly #uniforms = { uScale: { value: 600 } };
  readonly #trailUniforms = { uTime: { value: 0 } };
  #alive = 0;
  #nextTrail = 0;
  #trails = 0;
  #seed = 7;
  #time = 0;

  constructor(ground: Ground) {
    this.#ground = ground;
    this.root.name = 'life.cleaning';
    this.#geo.setAttribute('position', new THREE.BufferAttribute(this.#pos, 3));
    this.#geo.setAttribute('color', new THREE.BufferAttribute(this.#col, 3));
    this.#geo.setAttribute('aSize', new THREE.BufferAttribute(this.#size, 1));
    this.#geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.#alpha, 1));
    this.#geo.setDrawRange(0, 0);
    // per-instance uniforms (uScale) make this material per object, not cached
    const points = new THREE.Points(this.#geo, new THREE.ShaderMaterial({ uniforms: this.#uniforms, vertexShader: FX_VERTEX, fragmentShader: FX_FRAGMENT, transparent: true, depthWrite: false }));
    points.name = 'life.cleaning.particles';
    points.frustumCulled = false;
    points.visible = false;
    const size = new THREE.Vector2();
    points.onBeforeRender = (renderer, _scene, camera) => {
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 75;
      this.#uniforms.uScale.value = renderer.getDrawingBufferSize(size).y / 2 / Math.tan((fov * Math.PI) / 360);
    };
    // own geometry: it carries this pool's per-instance birth times
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.#trail = new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({
      uniforms: this.#trailUniforms,
      vertexShader: TRAIL_VERTEX,
      fragmentShader: TRAIL_FRAGMENT,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    }), MAX_TRAIL);
    this.#born = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TRAIL).fill(-1e6), 1);
    quad.setAttribute('aBorn', this.#born);
    this.#trail.name = 'life.cleaning.trail';
    this.#trail.count = 0;
    this.#trail.frustumCulled = false;
    this.#trail.visible = false;
    this.root.add(points, this.#trail);
  }

  get alive(): number {
    return this.#alive;
  }

  get trails(): number {
    return this.#trails;
  }

  /** Brush dust: a slow, spreading puff around `at`. */
  dust(at: Vec3, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = this.#rand() * Math.PI * 2;
      const v = 0.3 + this.#rand() * 0.6;
      this.#spawn(Kind.Dust, at, Math.cos(a) * v, 0.4 + this.#rand() * 0.5, Math.sin(a) * v, 1.2 + this.#rand(), 0.12 + this.#rand() * 0.1);
    }
  }

  /** Water spray: a cone of drops from `at` along `dir` (unit, horizontal); drops wet the ground they hit. */
  spray(at: Vec3, dir: { x: number; z: number }, count: number, speed = 4.5): void {
    for (let i = 0; i < count; i++) {
      const spread = (this.#rand() - 0.5) * 0.9;
      const dx = dir.x * Math.cos(spread) - dir.z * Math.sin(spread);
      const dz = dir.x * Math.sin(spread) + dir.z * Math.cos(spread);
      const v = speed * (0.6 + this.#rand() * 0.5);
      this.#spawn(Kind.Drop, at, dx * v, -0.5 + this.#rand() * 1.5, dz * v, 1.5, 0.025 + this.#rand() * 0.02);
    }
  }

  /** Pickup: sparks flying from each source toward `to`. */
  pickup(sources: readonly Vec3[], to: Vec3): void {
    for (const s of sources) {
      const t = 0.45;
      this.#spawn(Kind.Spark, s, (to.x - s.x) / t, (to.y - s.y) / t + (GRAVITY * t) / 2, (to.z - s.z) / t, t, 0.035);
    }
  }

  /** A wet patch on the ground at (x, z), `w` wide and `l` long along `yaw`. */
  wet(x: number, z: number, yaw: number, w: number, l: number): void {
    const i = this.#nextTrail;
    this.#nextTrail = (i + 1) % MAX_TRAIL;
    this.#trails = Math.min(MAX_TRAIL, this.#trails + 1);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, this.#ground(x, z) + 0.06, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(w, 1, l));
    this.#trail.setMatrixAt(i, m);
    this.#born.setX(i, this.#time);
    this.#born.needsUpdate = true;
    this.#trail.instanceMatrix.needsUpdate = true;
    this.#trail.count = this.#trails;
    this.#trail.visible = true;
  }

  update(dt: number): void {
    this.#time += dt;
    this.#trailUniforms.uTime.value = this.#time;
    let i = 0;
    while (i < this.#alive) {
      const o = i * 7;
      const age = this.#sim[o + 3]! + dt;
      const life = this.#sim[o + 4]!;
      const kind = this.#sim[o + 5]! as Kind;
      if (age >= life) {
        this.#kill(i);
        continue;
      }
      this.#sim[o + 3] = age;
      if (kind !== Kind.Dust) this.#sim[o + 1] = this.#sim[o + 1]! - GRAVITY * dt;
      else for (const k of [0, 2]) this.#sim[o + k] = this.#sim[o + k]! * (1 - 1.5 * dt);
      for (let k = 0; k < 3; k++) this.#pos[i * 3 + k] = this.#pos[i * 3 + k]! + this.#sim[o + k]! * dt;
      const x = this.#pos[i * 3]!;
      const z = this.#pos[i * 3 + 2]!;
      if (kind === Kind.Drop && this.#pos[i * 3 + 1]! < this.#ground(x, z)) {
        // a drop that lands wets the spot (sparsely: the trail pool is small)
        if (this.#rand() < 0.04) this.wet(x, z, this.#rand() * Math.PI, 0.5, 0.5);
        this.#kill(i);
        continue;
      }
      const u = age / life;
      this.#alpha[i] = kind === Kind.Dust ? 0.45 * (1 - u) : kind === Kind.Drop ? 0.8 : 1 - u;
      this.#size[i] = this.#sim[o + 6]! * (kind === Kind.Dust ? 1 + 3 * u : 1);
      i += 1;
    }
    this.#geo.setDrawRange(0, this.#alive);
    for (const name of ['position', 'color', 'aSize', 'aAlpha']) this.#geo.getAttribute(name).needsUpdate = true;
    const points = this.root.children[0]!;
    points.visible = this.#alive > 0;
    this.#trail.visible = this.#trails > 0;
  }

  dispose(): void {
    this.#geo.dispose();
    for (const o of this.root.children) ((o as THREE.Mesh).material as THREE.Material).dispose();
    this.#trail.geometry.dispose();
    this.#trail.dispose();
    this.root.removeFromParent();
  }

  #spawn(kind: Kind, at: Vec3, vx: number, vy: number, vz: number, life: number, size: number): void {
    if (this.#alive >= MAX_FX) return;
    const i = this.#alive++;
    this.#sim.set([vx, vy, vz, 0, life, kind, size], i * 7);
    this.#pos.set([at.x, at.y, at.z], i * 3);
    const shade = 0.85 + this.#rand() * 0.3;
    const [r, g, b] = COLORS[kind];
    this.#col.set([r * shade, g * shade, b * shade], i * 3);
    this.#size[i] = size;
    this.#alpha[i] = 0;
  }

  #kill(i: number): void {
    const last = this.#alive - 1;
    if (i !== last) {
      this.#sim.copyWithin(i * 7, last * 7, last * 7 + 7);
      this.#pos.copyWithin(i * 3, last * 3, last * 3 + 3);
      this.#col.copyWithin(i * 3, last * 3, last * 3 + 3);
      this.#size[i] = this.#size[last]!;
      this.#alpha[i] = this.#alpha[last]!;
    }
    this.#alive = last;
  }

  #rand(): number {
    this.#seed = (this.#seed * 1664525 + 1013904223) >>> 0;
    return this.#seed / 4294967296;
  }
}
