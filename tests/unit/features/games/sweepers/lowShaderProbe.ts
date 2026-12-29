// Low-quality shader fingerprint: the source every low world material compiles to, hashed (pinned in realismDetail.test.ts).
import * as THREE from 'three';
import { beginQualitySession } from '../../../../../src/features/games/sweepers/lib/engine/quality';
import { groundMaterial, litMaterial, nightGlowMaterial, panelMaterial, rustMaterial, type GroundKind } from '../../../../../src/features/games/sweepers/lib/world/materials';

export function lowShaderHash(): string {
  beginQualitySession('low');
  const mats: THREE.Material[] = [litMaterial(), rustMaterial(), panelMaterial(), nightGlowMaterial(),
    ...(['terrain', 'road', 'sidewalk', 'path', 'rail', 'stairs'] as GroundKind[]).map((k) => groundMaterial(k))];
  let text = '';
  for (const m of mats) {
    const lib = m instanceof THREE.MeshBasicMaterial ? THREE.ShaderLib.basic : THREE.ShaderLib.physical;
    const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
    text += (`${m.type}|${JSON.stringify(m.defines ?? {})}|${m.customProgramCacheKey()}|${shader.vertexShader}|${shader.fragmentShader}`);
  }
  // two FNV-1a 32-bit lanes (no node:crypto in the browser-typed test build)
  let a = 2166136261;
  let b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
  }
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}:${text.length}`;
}
