import * as THREE from 'three';
import type { GlobeApi, GlobeOptions, GlobePoint } from '../../types';
import { RAD, angleBetween, clamp, easeInOutCubic, latLonToVec, lerp, slerp, sunDirection, vecToLatLon, wrapLon, type Vec3 } from './geo';
import * as glsl from './shaders';
import { applyTheme } from './theme';
import { MAX_LAT, MAX_ZOOM, MIN_ZOOM, createView, degreesPerPixel, flightDip, pickNearest, project } from './view';
import { decodeLine, isMapEdge, simplify, toSegments, type Line, type WorldFile } from './world';

const WORLD_URL = '/radio/world.json';
const HOME = { lat: 47.16, lon: 19.5 };
const AIM_RADIUS = 26;
const PICK_RADIUS = { mouse: 10, touch: 24 };
const DRAG_THRESHOLD = { mouse: 4, touch: 9 };
const SETTLE_MS = 140;
const VIEW_MS = 80;
/** Frame spacing when only the active marker is animating. */
const AMBIENT_MS = 33;
const MAX_SPIN = 260; // degrees per second, so a hard fling stays followable
/** Coast detail (degrees) that is enough while it stays below about a pixel. */
const FAR_DETAIL = 0.08;
const AUTO_ROTATE_SPEED = 3; // degrees per second at zoom 1

interface Flight {
  from: Vec3;
  to: Vec3;
  lnFrom: number;
  lnTo: number;
  dip: number;
  start: number;
  duration: number;
}

/** Equirectangular map: red = land, green = soft glow along the coast. */
function paintLandMap(rings: Line[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const x = (lon: number) => ((lon + 180) / 360) * canvas.width;
  const y = (lat: number) => ((90 - lat) / 180) * canvas.height;
  const fill = new Path2D();
  const coast = new Path2D();
  for (const ring of rings) {
    ring.forEach((point, i) => {
      const previous = ring[i - 1];
      if (previous) fill.lineTo(x(point[0]), y(point[1]));
      else fill.moveTo(x(point[0]), y(point[1]));
      if (previous && !isMapEdge(previous, point)) coast.lineTo(x(point[0]), y(point[1]));
      else coast.moveTo(x(point[0]), y(point[1]));
    });
    fill.closePath();
  }
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = 'lighter';
  context.fillStyle = '#f00';
  context.fill(fill, 'evenodd');
  context.lineJoin = 'round';
  for (const [width, alpha] of [[18, 0.07], [12, 0.1], [7, 0.16], [3.5, 0.24]] as const) {
    context.lineWidth = width;
    context.strokeStyle = `rgb(0 255 0 / ${alpha})`;
    context.stroke(coast);
  }
  return canvas;
}

/** One quad per segment. Plain vertices, not instancing: software renderers pay a full draw call per instance. */
function lineGeometry(segments: Float32Array, along?: Float32Array): THREE.BufferGeometry {
  const count = segments.length / 6;
  const corners = new Int8Array(count * 8);
  const ends = new Float32Array(count * 24);
  const ranges = new Float32Array(along ? count * 8 : 0);
  const index = new Uint32Array(count * 6);
  for (let i = 0; i < count; i++) {
    corners.set([0, -1, 1, -1, 1, 1, 0, 1], i * 8);
    index.set([0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner), i * 6);
    for (let corner = 0; corner < 4; corner++) {
      ends.set(segments.subarray(i * 6, i * 6 + 6), (i * 4 + corner) * 6);
      if (along) ranges.set(along.subarray(i * 2, i * 2 + 2), (i * 4 + corner) * 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  const buffer = new THREE.InterleavedBuffer(ends, 6);
  geometry.setAttribute('position', new THREE.BufferAttribute(corners, 2));
  geometry.setAttribute('aStart', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute('aEnd', new THREE.InterleavedBufferAttribute(buffer, 3, 3));
  if (along) geometry.setAttribute('aAlong', new THREE.BufferAttribute(ranges, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

function fillGeometry(ring: Line): THREE.BufferGeometry {
  const contour = ring.slice(0, -1).map(([lon, lat]) => new THREE.Vector2(lon, lat));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(contour.flatMap((p) => latLonToVec(p.y, p.x)), 3));
  geometry.setIndex(THREE.ShapeUtils.triangulateShape(contour, []).flat());
  return geometry;
}

function starGeometry(count: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const sizes: number[] = [];
  for (let i = 0; i < count; i++) {
    const y = Math.random() * 2 - 1;
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    positions.push(r * Math.cos(angle), y, r * Math.sin(angle));
    sizes.push(Math.random() ** 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  return geometry;
}

/** Great circle between two places, lifted off the surface in the middle. */
function arcGeometry(from: Vec3, to: Vec3): THREE.BufferGeometry {
  const steps = 96;
  const lift = angleBetween(from, to) * 0.06;
  const at = (t: number) => slerp(from, to, t).map((v) => v * (1 + lift * Math.sin(Math.PI * t)));
  const segments: number[] = [];
  const along: number[] = [];
  for (let i = 0; i < steps; i++) {
    segments.push(...at(i / steps), ...at((i + 1) / steps));
    along.push(i / steps, (i + 1) / steps);
  }
  return lineGeometry(new Float32Array(segments), new Float32Array(along));
}

function createRenderer(): THREE.WebGLRenderer {
  try {
    return new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  } catch (cause) {
    throw new Error('A 3D földgömbhöz WebGL2 szükséges, de ez a böngésző nem támogatja.', { cause });
  }
}

export function createGlobe(container: HTMLElement, options: GlobeOptions): GlobeApi {
  const renderer = createRenderer();
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab';
  canvas.setAttribute('aria-hidden', 'true');
  const previousTouchAction = container.style.touchAction;
  container.style.touchAction = 'none';
  container.appendChild(canvas);

  // ---- Scene -------------------------------------------------------------------------------------------------
  const scene = new THREE.Scene();
  renderer.sortObjects = false; // the globe pass is added first; MAX blending makes the order of the rest irrelevant
  const camera = new THREE.Camera(); // unused by the shaders, required by render()
  const landMap = new THREE.CanvasTexture(document.createElement('canvas'));
  landMap.generateMipmaps = false;
  landMap.minFilter = THREE.LinearFilter;
  landMap.wrapS = THREE.RepeatWrapping;

  const uniforms = {
    uCenter: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() },
    uUp: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Vector3() },
    uRes: { value: new THREE.Vector2() },
    uDistance: { value: 1 },
    uFocal: { value: 1 },
    uDpr: { value: 1 },
    uZoom: { value: 1 },
    uTime: { value: 0 },
    uLand: { value: landMap },
    uVoid: { value: new THREE.Color(0) },
    uBlue: { value: new THREE.Color(0) },
    uCyan: { value: new THREE.Color(0) },
    uIndigo: { value: new THREE.Color(0) },
    uText: { value: new THREE.Color(0) }
  };

  const material = (vertexShader: string, fragmentShader: string, own: Record<string, THREE.IUniform> = {}, defines = {}) =>
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines,
      uniforms: { ...uniforms, ...own },
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor
    });
  const lineMaterial = (width: number, halo: number, core: number, glow: number, tint: number) =>
    material(glsl.lineVertex, glsl.lineFragment, {
      uWidth: { value: width },
      uHalo: { value: halo },
      uCore: { value: core },
      uGlow: { value: glow },
      uTint: { value: tint }
    });

  const add = <T extends THREE.Mesh | THREE.Points>(object: T): T => {
    object.frustumCulled = false;
    scene.add(object);
    return object;
  };

  const globeMaterial = material(glsl.globeVertex, glsl.globeFragment);
  globeMaterial.blending = THREE.NoBlending;
  add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), globeMaterial));
  add(new THREE.Points(starGeometry(5000), material(glsl.starVertex, glsl.starFragment)));

  const arcMaterial = material(
    glsl.lineVertex,
    glsl.lineFragment,
    {
      uWidth: { value: 1.6 }, uHalo: { value: 4 }, uCore: { value: 1 }, uGlow: { value: 0.5 }, uTint: { value: 1 },
      uHead: { value: 0 }, uAlpha: { value: 0 }
    },
    { ARC: '' }
  );
  const arc = add(new THREE.Mesh(new THREE.BufferGeometry(), arcMaterial));
  arc.visible = false;

  const dots = add(new THREE.Points(new THREE.BufferGeometry(), material(glsl.dotVertex, glsl.dotFragment)));
  dots.visible = false;

  const marker = (radius: number, pulse: number) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const own = { uRadius: { value: radius }, uPulse: { value: pulse } };
    const points = add(new THREE.Points(geometry, material(glsl.ringVertex, glsl.ringFragment, own)));
    points.visible = false;
    return points;
  };
  const hoverRing = marker(8, 0);
  const activeRing = marker(10, 1);
  const placeMarker = (ring: THREE.Points, index: number) => {
    ring.visible = index >= 0;
    if (index < 0) return;
    const attribute = ring.geometry.getAttribute('position') as THREE.BufferAttribute;
    attribute.set(positions.subarray(index * 3, index * 3 + 3));
    attribute.needsUpdate = true;
  };

  let coast: { near: THREE.Mesh; far: THREE.Mesh } | null = null;

  // ---- State -------------------------------------------------------------------------------------------------
  let points: GlobePoint[] = [];
  let positions = new Float32Array(0);
  let activeId: string | null = null;
  let playing = false;
  let width = 0;
  let height = 0;
  let lat = HOME.lat;
  let lon = HOME.lon;
  let lnZoom = 0;
  let lnZoomTarget = 0;
  let velocityLat = 0; // degrees per second
  let velocityLon = 0;
  let autoRotate = false;
  let flight: Flight | null = null;
  let arcFadeStart = 0;
  let view = createView(lat, lon, 1, 1, 1);

  let frameId = 0;
  let lastFrame = 0;
  let lastRender = 0;
  let dirty = true;
  let viewPending = true;
  let lastViewEvent = 0;
  let aimPending = false;
  let lastUserMove = 0;
  let contextLost = false;
  let disposed = false;

  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const abort = new AbortController();
  const listen = { signal: abort.signal };

  const invalidate = () => {
    dirty = true;
    schedule();
  };
  function schedule() {
    if (frameId || disposed || contextLost || document.hidden || !width || !height) return;
    frameId = requestAnimationFrame(frame);
  }
  const refreshView = () => {
    view = createView(lat, lon, Math.exp(lnZoom), Math.max(width, 1), Math.max(height, 1));
  };
  const moved = () => {
    refreshView();
    viewPending = true;
    invalidate();
  };
  const turn = (dLat: number, dLon: number) => {
    lat = clamp(lat + dLat, -MAX_LAT, MAX_LAT);
    lon = wrapLon(lon + dLon);
  };
  /** The user took over: whatever was moving by itself stops. */
  const takeOver = () => {
    flight = null;
    autoRotate = false;
    velocityLat = velocityLon = 0;
    lnZoomTarget = lnZoom;
  };
  /** Only a drag aims: zooming must never change the station. */
  const dragged = () => {
    aimPending = true;
    lastUserMove = performance.now();
  };

  // ---- Frame loop --------------------------------------------------------------------------------------------
  /** Advances the animations; returns whether the view is still moving by itself. */
  function step(now: number, dt: number): boolean {
    if (flight) {
      const t = clamp((now - flight.start) / flight.duration, 0, 1);
      const eased = easeInOutCubic(t);
      const position = vecToLatLon(slerp(flight.from, flight.to, eased));
      lat = clamp(position.lat, -MAX_LAT, MAX_LAT);
      lon = position.lon;
      lnZoom = lnZoomTarget = lerp(flight.lnFrom, flight.lnTo, eased) - flight.dip * Math.sin(Math.PI * eased) ** 2;
      arcMaterial.uniforms.uHead!.value = Math.min(1, eased * 1.25);
      if (t >= 1) {
        flight = null;
        arcFadeStart = now;
      }
      refreshView();
      viewPending = true;
      return true;
    }
    let moving = false;
    if (Math.hypot(velocityLat, velocityLon) > degreesPerPixel(view) * 4) {
      turn(velocityLat * dt, velocityLon * dt);
      const decay = Math.exp(-dt * 4.5);
      velocityLat *= decay;
      velocityLon *= decay;
      moving = true;
    } else {
      velocityLat = velocityLon = 0;
    }
    if (lnZoom !== lnZoomTarget) {
      const next = motionQuery.matches ? lnZoomTarget : lerp(lnZoom, lnZoomTarget, 1 - Math.exp(-dt * 11));
      lnZoom = Math.abs(next - lnZoomTarget) < 0.0015 ? lnZoomTarget : next;
      moving = true;
    }
    if (autoRotate && !motionQuery.matches && !pointers.size) {
      turn(0, (AUTO_ROTATE_SPEED * dt) / Math.exp(lnZoom));
      moving = true;
    }
    if (moving) {
      refreshView();
      viewPending = true;
    }
    return moving;
  }

  function frame(now: number) {
    frameId = 0;
    if (!width || !height) return;
    const dt = clamp((now - lastFrame) / 1000, 0.001, 0.05);
    lastFrame = now;
    const moving = step(now, dt);

    let fading = false;
    if (arc.visible && !flight) {
      const left = 1 - (now - arcFadeStart) / 900;
      arcMaterial.uniforms.uAlpha!.value = Math.max(0, left);
      arc.visible = fading = left > 0;
      dirty = true;
    }

    const ambient = playing && activeRing.visible && !motionQuery.matches;
    if (dirty || moving || (ambient && now - lastRender >= AMBIENT_MS)) {
      lastRender = now;
      dirty = false;
      render(now);
      if (mouse) updateHover();
    }

    if (viewPending && now - lastViewEvent >= VIEW_MS) {
      viewPending = false;
      lastViewEvent = now;
      options.onView?.(lat, lon);
    }
    if (aimPending && !moving && !pointers.size && now - lastUserMove >= SETTLE_MS) {
      aimPending = false;
      const index = pickNearest(positions, view, width / 2, height / 2, AIM_RADIUS);
      options.onAim(points[index]?.id ?? null);
    }
    if (moving || fading || ambient || dirty || viewPending || (aimPending && !pointers.size)) schedule();
  }

  function render(now: number) {
    const dpr = renderer.getPixelRatio();
    uniforms.uCenter.value.fromArray(view.center);
    uniforms.uRight.value.fromArray(view.right);
    uniforms.uUp.value.fromArray(view.up);
    uniforms.uSun.value.fromArray(sunDirection(new Date()));
    uniforms.uDistance.value = view.distance;
    uniforms.uFocal.value = view.focal * dpr;
    uniforms.uZoom.value = Math.exp(lnZoom);
    uniforms.uTime.value = motionQuery.matches ? 0 : (now / 1000) % 1000;
    if (coast) {
      coast.far.visible = degreesPerPixel(view) * 1.2 > FAR_DETAIL;
      coast.near.visible = !coast.far.visible;
    }
    renderer.render(scene, camera);
  }

  // ---- Hover -------------------------------------------------------------------------------------------------
  let mouse: { x: number; y: number } | null = null;
  let hovered = { id: null as string | null, x: 0, y: 0 };

  function updateHover() {
    const index = mouse && !pointers.size && !flight ? pickNearest(positions, view, mouse.x, mouse.y, PICK_RADIUS.mouse) : -1;
    const screen = index < 0 ? null : project(view, [positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!]);
    const next = screen ? { id: points[index]!.id, ...screen } : { id: null, x: 0, y: 0 };
    if (next.id === hovered.id && Math.hypot(next.x - hovered.x, next.y - hovered.y) < 0.5) return;
    if (next.id !== hovered.id) {
      placeMarker(hoverRing, index);
      invalidate();
    }
    hovered = next;
    canvas.style.cursor = pointers.size ? 'grabbing' : next.id ? 'pointer' : 'grab';
    options.onHover?.(next.id, next.x, next.y);
  }

  // ---- Pointer input -----------------------------------------------------------------------------------------
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture = { startX: 0, startY: 0, dragging: false, pinched: false, lastMove: 0 };

  const toLocal = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const kind = (event: PointerEvent) => (event.pointerType === 'mouse' ? 'mouse' : 'touch');
  /** Midpoint and spread of the fingers on the globe. */
  const grip = () => {
    const [a, b] = [...pointers.values()];
    if (!a) return { x: 0, y: 0, spread: 0 };
    if (!b) return { ...a, spread: 0 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const at = toLocal(event);
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, at);
    takeOver();
    if (pointers.size === 1) gesture = { startX: at.x, startY: at.y, dragging: false, pinched: false, lastMove: event.timeStamp };
    else {
      gesture.dragging = gesture.pinched = true;
      aimPending = false;
    }
    schedule();
  }, listen);

  canvas.addEventListener('pointermove', (event) => {
    const at = toLocal(event);
    if (event.pointerType === 'mouse') mouse = at;
    if (!pointers.has(event.pointerId)) {
      if (mouse) updateHover();
      return;
    }
    if (!gesture.dragging) {
      if (Math.hypot(at.x - gesture.startX, at.y - gesture.startY) < DRAG_THRESHOLD[kind(event)]) return;
      gesture.dragging = true;
      pointers.set(event.pointerId, at); // start from here, so the globe does not jump by the threshold
      canvas.style.cursor = 'grabbing';
      updateHover();
      return;
    }
    const before = grip();
    pointers.set(event.pointerId, at);
    const after = grip();

    const perPixel = degreesPerPixel(view);
    const dLat = (after.y - before.y) * perPixel;
    const dLon = (-(after.x - before.x) * perPixel) / Math.max(Math.cos(lat * RAD), 0.25);
    turn(dLat, dLon);
    const dt = Math.max((event.timeStamp - gesture.lastMove) / 1000, 0.004);
    gesture.lastMove = event.timeStamp;
    velocityLat = clamp(lerp(velocityLat, dLat / dt, 0.35), -MAX_SPIN, MAX_SPIN);
    velocityLon = clamp(lerp(velocityLon, dLon / dt, 0.35), -MAX_SPIN, MAX_SPIN);
    if (before.spread > 0 && after.spread > 0) {
      lnZoom = lnZoomTarget = clamp(lnZoom + Math.log(after.spread / before.spread), Math.log(MIN_ZOOM), Math.log(MAX_ZOOM));
      velocityLat = velocityLon = 0;
    }
    if (!gesture.pinched) dragged();
    moved();
  }, listen);

  const release = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) return;
    // A finger that rested before lifting does not throw the globe.
    if (motionQuery.matches || event.timeStamp - gesture.lastMove > 70) velocityLat = velocityLon = 0;
    canvas.style.cursor = 'grab';
    if (gesture.dragging) {
      if (!gesture.pinched) dragged();
    } else if (event.type === 'pointerup') {
      const at = toLocal(event);
      const picked = points[pickNearest(positions, view, at.x, at.y, PICK_RADIUS[kind(event)])];
      if (picked) {
        aimPending = false;
        options.onPick(picked.id);
      }
    }
    schedule();
  };
  canvas.addEventListener('pointerup', release, listen);
  canvas.addEventListener('pointercancel', release, listen);
  canvas.addEventListener('pointerleave', () => {
    mouse = null;
    updateHover();
  }, listen);

  const zoomTo = (lnTarget: number) => {
    lnZoomTarget = clamp(lnTarget, Math.log(MIN_ZOOM), Math.log(MAX_ZOOM));
    schedule();
  };
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const target = flight ? lnZoom : lnZoomTarget;
    takeOver();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
    // Trackpad pinches arrive as ctrl+wheel with small deltas.
    zoomTo(target - clamp(pixels * (event.ctrlKey ? 0.01 : 0.0018), -0.6, 0.6));
  }, { ...listen, passive: false });

  // ---- Environment -------------------------------------------------------------------------------------------
  const resize = () => {
    width = container.clientWidth;
    height = container.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(uniforms.uRes.value);
    uniforms.uDpr.value = renderer.getPixelRatio();
    refreshView();
    if (!contextLost) render(performance.now()); // resizing clears the canvas: repaint now to avoid a blank flash
    schedule();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  const retheme = () => {
    applyTheme(uniforms);
    invalidate();
  };
  const themeObserver = new MutationObserver(retheme);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  motionQuery.addEventListener('change', invalidate, listen);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return invalidate();
    cancelAnimationFrame(frameId);
    frameId = 0;
  }, listen);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); // lets the browser restore it
    contextLost = true;
    cancelAnimationFrame(frameId);
    frameId = 0;
  }, listen);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    invalidate();
  }, listen);

  async function loadWorld() {
    const response = await fetch(WORLD_URL, listen);
    if (!response.ok) throw new Error(`${WORLD_URL}: HTTP ${response.status}`);
    const world = (await response.json()) as WorldFile;
    if (disposed) return;
    const decode = (lines: number[][]) => lines.map((data) => decodeLine(data, world.scale));
    const land = decode(world.land);
    const home = decode(world.home);

    landMap.dispose(); // the placeholder had another size
    landMap.image = paintLandMap(land);
    landMap.needsUpdate = true;
    for (const ring of home) add(new THREE.Mesh(fillGeometry(ring), material(glsl.fillVertex, glsl.fillFragment)));
    add(new THREE.Mesh(lineGeometry(toSegments(decode(world.borders))), lineMaterial(0.9, 1.6, 0.5, 0.15, 0)));
    const coastMaterial = lineMaterial(1.1, 3, 0.92, 0.42, 0.18);
    const farLand = land.map((ring) => simplify(ring, FAR_DETAIL));
    coast = {
      near: add(new THREE.Mesh(lineGeometry(toSegments(land)), coastMaterial)),
      far: add(new THREE.Mesh(lineGeometry(toSegments(farLand)), coastMaterial))
    };
    add(new THREE.Mesh(lineGeometry(toSegments(home)), lineMaterial(1.3, 4, 0.95, 0.45, 1)));
    invalidate();
  }
  loadWorld().catch((error: unknown) => {
    // The globe stays usable without outlines.
    if (!disposed) console.warn('[radio] world outlines failed to load', error);
  });

  applyTheme(uniforms);
  resize();

  // ---- API ---------------------------------------------------------------------------------------------------
  const indexOf = (id: string | null) => (id === null ? -1 : points.findIndex((point) => point.id === id));

  return {
    setPoints(next) {
      points = next;
      positions = new Float32Array(next.flatMap((point) => latLonToVec(point.lat, point.lon)));
      const sizes = next.map((point) => clamp(1.7 + 0.65 * Math.log2(Math.max(1, point.weight)), 1.7, 5));
      dots.geometry.dispose();
      dots.geometry = new THREE.BufferGeometry();
      dots.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      dots.geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
      dots.visible = next.length > 0;
      placeMarker(activeRing, indexOf(activeId));
      placeMarker(hoverRing, indexOf(hovered.id));
      invalidate();
    },
    setActive(placeId) {
      activeId = placeId;
      placeMarker(activeRing, indexOf(placeId));
      invalidate();
    },
    setPlaying(on) {
      playing = on;
      (activeRing.material as THREE.ShaderMaterial).uniforms.uPulse!.value = on ? 2 : 1;
      invalidate();
    },
    flyTo(targetLat, targetLon, { zoom, instant = false } = {}) {
      const lnTo = zoom === undefined ? lnZoomTarget : Math.log(clamp(zoom, MIN_ZOOM, MAX_ZOOM));
      const to = latLonToVec(clamp(targetLat, -MAX_LAT, MAX_LAT), targetLon);
      const keepRotating = autoRotate && instant;
      takeOver();
      autoRotate = keepRotating;
      aimPending = false;
      arc.visible = false;
      if (instant || motionQuery.matches) {
        ({ lat, lon } = vecToLatLon(to));
        lnZoom = lnZoomTarget = lnTo;
        moved();
        return;
      }
      const angle = angleBetween(view.center, to);
      flight = {
        from: view.center,
        to,
        lnFrom: lnZoom,
        lnTo,
        dip: flightDip(angle, Math.exp(lnZoom), Math.exp(lnTo)),
        start: performance.now(),
        duration: 700 + 1500 * Math.sqrt(angle / Math.PI) + 120 * Math.abs(lnTo - lnZoom)
      };
      if (angle > 0.04) {
        arc.geometry.dispose();
        arc.geometry = arcGeometry(view.center, to);
        arcMaterial.uniforms.uHead!.value = 0;
        arcMaterial.uniforms.uAlpha!.value = 1;
        arc.visible = true;
      }
      invalidate();
    },
    zoomBy(factor) {
      if (!(factor > 0)) return;
      const target = flight ? lnZoom : lnZoomTarget;
      takeOver();
      zoomTo(target + Math.log(factor));
    },
    setAutoRotate(on) {
      autoRotate = on;
      schedule();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      abort.abort(); // every listener and the fetch
      resizeObserver.disconnect();
      themeObserver.disconnect();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      });
      landMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // browsers cap live contexts; do not wait for the garbage collector
      canvas.remove();
      container.style.touchAction = previousTouchAction;
    }
  };
}
