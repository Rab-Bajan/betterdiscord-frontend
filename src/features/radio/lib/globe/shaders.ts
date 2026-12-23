// Everything is projected with the View basis (view.ts), so what is drawn and what is picked always agree.
// All layers above the globe pass blend with MAX: overlapping glows never burn out to white.

const COMMON = /* glsl */ `
precision highp float;
uniform vec3 uCenter, uRight, uUp;
uniform vec3 uVoid, uBlue, uCyan, uIndigo, uText;
uniform vec2 uRes;
uniform float uDistance, uFocal, uDpr, uZoom, uTime;
`;

const PROJECT = /* glsl */ `
vec2 toScreen(vec3 p) {
  return vec2(dot(p, uRight), dot(p, uUp)) * uFocal / (uDistance - dot(p, uCenter));
}
// 0 behind the horizon, easing to 1 just in front of it.
float horizon(vec3 p) {
  float r = max(length(p), 1.0);
  float limit = acos(1.0 / uDistance) + acos(1.0 / r);
  float facing = dot(p, uCenter) / r;
  return smoothstep(0.0, (1.0 - cos(limit)) * 0.22, facing - cos(limit));
}
`;

export const globeVertex = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Background, atmosphere, sphere, land tint, day/night and graticule in one full-screen pass. */
export const globeFragment = /* glsl */ `
${COMMON}
uniform sampler2D uLand;
uniform vec3 uSun;
const float PI = 3.14159265359;

float gridLine(float degrees_, float step_, float width) {
  float x = degrees_ / step_;
  float w = min(fwidth(x), fwidth(fract(x)));
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, abs(fract(x + 0.5) - 0.5) / max(w, 1e-6));
}

void main() {
  vec2 px = gl_FragCoord.xy - uRes * 0.5;
  vec3 ray = normalize(-uCenter * uFocal + uRight * px.x + uUp * px.y);
  float b = -uDistance * dot(uCenter, ray);
  float miss = sqrt(max(uDistance * uDistance - b * b, 0.0));
  float inside = 1.0 - smoothstep(-0.75, 0.75, (miss - 1.0) / max(fwidth(miss), 1e-6));

  // Space and atmosphere. The glow leans towards the sunlit limb.
  vec3 closest = uCenter * uDistance + ray * b;
  float lit = 0.55 + 0.45 * smoothstep(-0.6, 0.8, dot(normalize(closest), uSun));
  float halo = max(miss - 1.0, 0.0);
  vec3 space = uVoid + uIndigo * 0.05 * exp(-halo * 2.2);
  space += lit * (uBlue * 0.55 * exp(-halo * 26.0) + mix(uBlue, uIndigo, 0.5) * 0.26 * exp(-halo * 6.5));

  // Sphere.
  float t = b - sqrt(max(1.0 - miss * miss, 0.0));
  vec3 n = normalize(uCenter * uDistance + ray * t);
  float facing = clamp(dot(n, -ray), 0.0, 1.0);
  float lat = degrees(asin(clamp(n.y, -1.0, 1.0)));
  float lon = degrees(atan(n.x, n.z));
  vec4 land = texture2D(uLand, vec2(lon / 360.0 + 0.5, lat / 180.0 + 0.5));
  float sun = dot(n, uSun);
  float day = smoothstep(-0.18, 0.22, sun);

  vec3 ground = mix(uVoid, uIndigo, 0.045) * (0.75 + 0.25 * facing);
  ground += uBlue * (0.012 + 0.035 * day);
  ground += mix(uBlue, uIndigo, 0.35) * land.r * (0.10 + 0.10 * day);
  ground += uBlue * land.g * 0.34 / (1.0 + uZoom * 0.12);
  ground += uCyan * 0.05 * exp(-pow(sun / 0.012, 2.0));

  float polar = 1.0 - smoothstep(74.0, 80.0, abs(lat));
  float coarse = max(gridLine(lat, 15.0, 0.6 * uDpr), gridLine(lon, 15.0, 0.6 * uDpr) * polar);
  float fine = max(gridLine(lat, 3.0, 0.4 * uDpr), gridLine(lon, 3.0, 0.4 * uDpr) * polar);
  float edge = smoothstep(0.05, 0.45, facing);
  ground += uBlue * edge * (coarse * 0.10 + fine * 0.05 * smoothstep(2.5, 7.0, uZoom));

  float rim = 1.0 - facing;
  ground += lit * (uBlue * 0.42 * pow(rim, 3.5) + uCyan * 0.30 * pow(rim, 9.0));

  vec3 color = mix(space, ground, inside);
  // Half an 8-bit step of noise hides banding in the dark gradients.
  color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(color, 1.0);
}
`;

/** Screen-space capsules, one quad per segment: crisp core, soft halo. */
export const lineVertex = /* glsl */ `
${COMMON}
${PROJECT}
attribute vec3 aStart, aEnd;
uniform float uWidth, uHalo;
varying vec2 vLocal;
varying float vLength, vFade;
#ifdef ARC
attribute vec2 aAlong;
varying float vAlong;
#endif
void main() {
  float fadeStart = horizon(aStart);
  float fadeEnd = horizon(aEnd);
  if (max(fadeStart, fadeEnd) <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 a = toScreen(aStart);
  vec2 b = toScreen(aEnd);
  float len = distance(a, b);
  vec2 dir = len > 1e-4 ? (b - a) / len : vec2(1.0, 0.0);
  float reach = (uWidth * 0.5 + uHalo * 2.0 + 0.5) * uDpr;
  float along = position.x < 0.5 ? -reach : len + reach;
  vLocal = vec2(along, position.y * reach);
  vLength = len;
  vFade = mix(fadeStart, fadeEnd, position.x);
  #ifdef ARC
  vAlong = mix(aAlong.x, aAlong.y, position.x);
  #endif
  gl_Position = vec4((a + dir * along + vec2(-dir.y, dir.x) * vLocal.y) / (uRes * 0.5), 0.0, 1.0);
}
`;

export const lineFragment = /* glsl */ `
${COMMON}
uniform float uWidth, uHalo, uCore, uGlow, uTint;
varying vec2 vLocal;
varying float vLength, vFade;
#ifdef ARC
uniform float uHead, uAlpha;
varying float vAlong;
#endif
void main() {
  float d = length(vec2(vLocal.x - clamp(vLocal.x, 0.0, vLength), vLocal.y)) / uDpr;
  float core = 1.0 - smoothstep(uWidth * 0.5 - 0.5 / uDpr, uWidth * 0.5 + 0.5 / uDpr, d);
  float glow = exp(-d * d / (uHalo * uHalo));
  vec3 color = mix(uBlue, uCyan, uTint);
  float strength = vFade;
  #ifdef ARC
  if (vAlong > uHead) discard;
  strength *= uAlpha * (0.25 + 0.75 * exp((vAlong - uHead) * 4.0));
  #endif
  gl_FragColor = vec4((color * core * uCore + color * glow * uGlow) * strength, 1.0);
}
`;

export const fillVertex = /* glsl */ `
${COMMON}
${PROJECT}
varying float vFade;
void main() {
  vFade = horizon(position);
  gl_Position = vec4(toScreen(position) / (uRes * 0.5), 0.0, 1.0);
}
`;

export const fillFragment = /* glsl */ `
${COMMON}
varying float vFade;
void main() { gl_FragColor = vec4(mix(uVoid, uCyan, 0.08 + 0.2 / (1.0 + uZoom * 0.06)) * vFade, 1.0); }
`;

export const dotVertex = /* glsl */ `
${COMMON}
${PROJECT}
attribute float aSize;
varying float vRadius, vFade, vHeat;
void main() {
  vFade = horizon(position);
  if (vFade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  // Slightly smaller while the globe is small on screen (far away, or on a phone), so dense regions stay readable.
  float globePx = uFocal / uDpr / sqrt(uDistance * uDistance - 1.0);
  vRadius = aSize * mix(0.5, 1.2, smoothstep(5.0, 8.3, log(globePx)));
  vHeat = smoothstep(1.6, 4.5, aSize);
  gl_PointSize = (vRadius * 5.0 + 2.0) * uDpr;
  gl_Position = vec4(toScreen(position) / (uRes * 0.5), 0.0, 1.0);
}
`;

export const dotFragment = /* glsl */ `
${COMMON}
varying float vRadius, vFade, vHeat;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vRadius * 5.0 + 2.0);
  float core = 1.0 - smoothstep(vRadius - 0.5, vRadius + 0.5, d);
  float glow = exp(-d * d / (vRadius * vRadius * 1.7));
  vec3 color = mix(uCyan, uText, 0.15 + 0.55 * vHeat * (1.0 - smoothstep(0.0, vRadius, d)));
  // From afar small towns dim, so big cities stand out of dense regions.
  float level = mix(mix(0.42, 0.85, smoothstep(0.0, 1.8, log(uZoom))), 1.0, vHeat);
  gl_FragColor = vec4((color * core * 0.95 + uCyan * glow * 0.42) * level * (0.25 + 0.75 * vFade), 1.0);
}
`;

/** One marker: a steady ring; uPulse 1 adds a bright core, 2 also two ripples. */
export const ringVertex = /* glsl */ `
${COMMON}
${PROJECT}
varying float vFade;
void main() {
  vFade = horizon(position);
  gl_PointSize = 72.0 * uDpr;
  gl_Position = vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(toScreen(position) / (uRes * 0.5), 0.0, 1.0);
}
`;

export const ringFragment = /* glsl */ `
${COMMON}
uniform float uPulse, uRadius;
varying float vFade;
float ring(float d, float radius, float width) {
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0 / uDpr, abs(d - radius));
}
void main() {
  float d = length(gl_PointCoord - 0.5) * 72.0;
  vec3 color = mix(uCyan, uText, 0.35) * ring(d, uRadius, 1.6);
  if (uPulse > 0.5) {
    color = max(color, uText * (1.0 - smoothstep(3.6, 4.6, d)));
    color = max(color, uCyan * 0.5 * exp(-d * d / 90.0));
    for (int i = 0; i < 2 && uPulse > 1.5; i++) {
      float phase = fract(uTime * 0.45 + float(i) * 0.5);
      color = max(color, uCyan * ring(d, mix(uRadius, 34.0, phase), 1.2) * pow(1.0 - phase, 1.5));
    }
  }
  if (max(color.r, max(color.g, color.b)) < 0.004) discard;
  gl_FragColor = vec4(color * vFade, 1.0);
}
`;

/** Stars sit at infinity: position is a direction, and the globe hides the ones behind it. */
export const starVertex = /* glsl */ `
${COMMON}
attribute float aSize;
varying float vBright;
void main() {
  float depth = -dot(position, uCenter);
  float sinGlobe = 1.0 / uDistance;
  bool hidden_ = depth <= 0.05 || depth > sqrt(1.0 - sinGlobe * sinGlobe);
  vBright = aSize;
  gl_PointSize = (1.3 + aSize * 1.5) * uDpr;
  gl_Position = hidden_ ? vec4(2.0, 2.0, 2.0, 1.0)
    : vec4(vec2(dot(position, uRight), dot(position, uUp)) * uFocal / depth / (uRes * 0.5), 0.0, 1.0);
}
`;

export const starFragment = /* glsl */ `
${COMMON}
varying float vBright;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(mix(uText, uBlue, 0.35) * (1.0 - smoothstep(0.3, 1.0, d)) * (0.22 + 0.6 * vBright), 1.0);
}
`;
