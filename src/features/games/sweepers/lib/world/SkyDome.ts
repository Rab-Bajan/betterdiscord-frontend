// Égbolt-kupola (Közepes minőségtől): színátmenet a horizonttól (= köd/háttér színe, így a sziluettek
// beleolvadnak) a sötétebb, telítettebb zenitig, alatta a talaj színe, napkorong + udvar nappal, halvány
// holdkorong éjjel. Ugyanez az anyag rajzolja a környezeti térkép (PMREM) jelenetét is.
import * as THREE from 'three';

/** Inside the camera far plane (900 m). */
export const SKY_RADIUS = 800;

export interface SkyUniforms {
  [name: string]: THREE.IUniform;
  readonly uHorizon: THREE.IUniform<THREE.Color>;
  readonly uZenith: THREE.IUniform<THREE.Color>;
  readonly uGround: THREE.IUniform<THREE.Color>;
  readonly uSunColor: THREE.IUniform<THREE.Color>;
  /** Unit vector towards the sun (or the moon at night). */
  readonly uSunDir: THREE.IUniform<THREE.Vector3>;
  /** 0 sun disc + halo, 1 small dim moon disc. */
  readonly uMoon: THREE.IUniform<number>;
}

export function skyMaterial(): THREE.ShaderMaterial & { uniforms: SkyUniforms } {
  const uniforms: SkyUniforms = {
    uHorizon: { value: new THREE.Color(0x9fb4c9) },
    uZenith: { value: new THREE.Color(0x6f93c0) },
    uGround: { value: new THREE.Color(0x3a3a34) },
    uSunColor: { value: new THREE.Color(0xffffff) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoon: { value: 0 }
  };
  return new THREE.ShaderMaterial({
    name: 'sweepers.sky',
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    // the horizon must come out as exactly the (untone-mapped) fog colour
    toneMapped: false,
    vertexShader: /* glsl */ `
varying vec3 vSkyDir;
void main() {
  vSkyDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uMoon;
varying vec3 vSkyDir;
void main() {
  vec3 d = normalize(vSkyDir);
  vec3 col = mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.55));
  col = mix(col, uGround, smoothstep(0.0, -0.08, d.y));
  float c = max(dot(d, uSunDir), 0.0);
  float disc = mix(smoothstep(0.99955, 0.9998, c) * 5.0, smoothstep(0.99975, 0.9999, c) * 0.9, uMoon);
  float halo = (1.0 - uMoon) * (pow(c, 48.0) * 0.45 + pow(c, 6.0) * 0.12);
  col += uSunColor * (disc + halo) * smoothstep(-0.03, 0.02, d.y);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`
  }) as THREE.ShaderMaterial & { uniforms: SkyUniforms };
}

/** The visible dome: drawn first, never writes depth, centred on the camera every frame. */
export function skyDome(material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), material);
  mesh.name = 'sky';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.onBeforeRender = (_r, _s, camera) => {
    mesh.matrixWorld.setPosition(camera.matrixWorld.elements[12]!, camera.matrixWorld.elements[13]!, camera.matrixWorld.elements[14]!);
  };
  return mesh;
}
