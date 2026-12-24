import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HorseDef, Player, WeaponDef, World } from '../types';
import { createBody } from './body';
import type { Boost } from './boost';
import type { GearLevels } from './gear';
import { createHeld, onTop } from './held';
import { createHorse, grain, limb } from './horse';
import { createSparks } from './weapons';
import { createWings } from './wings';

const { clamp } = THREE.MathUtils;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const LOOK = 0.0022; // rad per mouse count
const EASE_SPEED = 48; // m/s above which the view turns faster, or it swings through the walls of thin towers
const JUMP_BUFFER = 150; // ms a jump pressed just before landing still counts
const CLICK_BUFFER = 150; // ms a click just before the weapon is ready still counts
const LOOK_UP = 0.9, AIM_UP = 1.45; // highest pitch, without and with a ranged weapon
const DEFAULT_HORSE: HorseDef = { id: 'szinva', name: 'Szinva', price: 0, maxSpeed: 14, accel: 8, jump: 6, color: 0x6b4423, mane: 0x2a1a0e, scale: 1 };

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyQ']);

const isTyping = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

/** Keyboard and mouse state; everything it listens to is removed when `signal` aborts. */
export function createInput(dom: HTMLElement, signal: AbortSignal) {
  const keys = new Set<string>();
  const state = { yaw: 0, pitch: -0.15, maxPitch: LOOK_UP, jumpAt: -Infinity, attack: false, attackAt: -Infinity };
  const locked = () => document.pointerLockElement === dom;
  const release = () => {
    keys.clear();
    state.jumpAt = state.attackAt = -Infinity;
    state.attack = false;
  };
  window.addEventListener('keydown', (e) => {
    if (!GAME_KEYS.has(e.code) || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) state.jumpAt = performance.now();
    if (locked()) e.preventDefault();
  }, { signal });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); }, { signal });
  window.addEventListener('blur', release, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); }, { signal });
  document.addEventListener('focusin', (e) => { if (isTyping(e.target)) release(); }, { signal });
  document.addEventListener('pointerlockchange', () => { if (!locked()) release(); }, { signal });
  dom.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !locked()) return; // the click that grabs the pointer is not an attack
    state.attack = true;
    state.attackAt = performance.now();
  }, { signal });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) state.attack = false; }, { signal });
  dom.addEventListener('click', () => {
    if (locked()) return;
    // Older browsers return undefined; newer ones reject right after Esc, and the next click works.
    void Promise.resolve(dom.requestPointerLock()).catch(() => {});
  }, { signal });
  document.addEventListener('mousemove', (e) => {
    if (!locked()) return;
    // Chrome sometimes reports a huge bogus jump around lock changes.
    state.yaw -= clamp(e.movementX, -250, 250) * LOOK;
    state.pitch = clamp(state.pitch - clamp(e.movementY, -250, 250) * LOOK, -1.2, Math.max(state.maxPitch, state.pitch));
  }, { signal });
  return { state, locked, down: (...codes: string[]) => codes.some((c) => keys.has(c)) };
}

/** Jacket sleeves and leather gloves holding the reins, in camera space (metres). Rider's left first. */
function buildArms() {
  const group = new THREE.Group();
  const cloth = onTop(grain(new THREE.MeshStandardMaterial({ color: 0x22324f, roughness: 0.95 }), new THREE.Vector3(420, 420, 420), 0.5));
  const glove = onTop(grain(new THREE.MeshStandardMaterial({ color: 0x26211f, roughness: 0.6 }), new THREE.Vector3(260, 260, 260), 0.45));
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const mesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, parent: THREE.Object3D) => {
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    m.receiveShadow = true; // or the arms stay sunlit on a shaded wall
    parent.add(m);
    parts.forEach((g) => g.dispose());
  };
  const arms = [-1, 1].map((side) => {
    const elbow = v(0.34 * side, -0.62, -0.12), wrist = v(0.125 * side, -0.3, -0.52);
    const arm = new THREE.Group(); // origin at the wrist, +y along the forearm, +z towards the rider's face
    const dir = wrist.clone().sub(elbow), len = dir.length();
    arm.quaternion.setFromUnitVectors(Y, dir.normalize());
    arm.position.copy(wrist);
    group.add(arm);

    const sleeve = [new THREE.Vector2(0.07, -len - 0.5)]; // reaches on past the elbow, for arms stretched out with a weapon
    for (let i = 0; i <= 48; i++) {
      const u = i / 48, folds = Math.sin(u * 34 + Math.sin(u * 9) * 2) * 0.0022 * Math.sin(u * Math.PI);
      sleeve.push(new THREE.Vector2(0.066 - 0.03 * u + 0.008 * Math.sin(u * 2.6) + folds, -len * (1 - u) - 0.012));
    }
    const hem = new THREE.Vector2(0.03, -0.014); // turned in, so the sleeve does not end in a paper-thin edge
    mesh([new THREE.LatheGeometry([...sleeve, hem], 28).scale(1, 1, 0.88),
      new THREE.TorusGeometry(0.0375, 0.0035, 8, 28).rotateX(Math.PI / 2).scale(1, 1, 0.88).translate(0, -0.03, 0)], cloth, arm);

    // Thumb-up fist: fingers stacked along z, curling from the knuckles in towards the other hand.
    const palm = new THREE.SphereGeometry(1, 20, 16).scale(0.021, 0.052, 0.044).translate(0.002 * side, 0.05, 0);
    const fist = new THREE.SphereGeometry(1, 18, 14).scale(0.021, 0.026, 0.041).translate(-0.01 * side, 0.09, -0.002); // closes the curl
    const cuff = new THREE.LatheGeometry([[0.029, -0.034], [0.03, -0.012], [0.0265, 0.01], [0.027, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)), 24)
      .scale(0.95, 1, 1.05);
    const fingers = [0, 1, 2, 3].flatMap((k) => {
      const z = 0.027 - k * 0.0195, r = [0.0108, 0.0112, 0.0108, 0.0095][k]!, reach = [0, 0.004, 0.002, -0.005][k]!;
      return limb([v(0.009 * side, 0.066, z), v(0.011 * side, 0.089 + reach, z), v(-0.003 * side, 0.105 + reach, z),
        v(-0.02 * side, 0.1 + reach, z), v(-0.025 * side, 0.084, z)], r);
    });
    const thumb = limb([v(0, 0.022, 0.026), v(-0.003 * side, 0.05, 0.041), v(-0.009 * side, 0.076, 0.044), v(-0.014 * side, 0.097, 0.039)], 0.0112);
    mesh([palm, fist, cuff, ...fingers, ...thumb], glove, arm);

    const grip = new THREE.Object3D(); // where the rein runs through the fist
    grip.position.set(-0.018 * side, 0.096, 0.012);
    arm.add(grip);
    return { arm, grip, side, rest: arm.position.clone(), turn: arm.quaternion.clone() };
  });
  return { group, arms };
}

export async function createPlayer(scene: THREE.Scene, camera: THREE.PerspectiveCamera, world: World, dom: HTMLElement): Promise<Player> {
  const horse = await createHorse();
  const wings = createWings(horse.root);
  const body = createBody(world);
  const rig = new THREE.Group();
  rig.add(horse.root);
  scene.add(rig);
  // on the rig, so the flames travel with the horse instead of being left behind it
  const flames = createSparks(rig);
  const fire = ['#fff1b8', '#ffb02e', '#ff5a1f'].map((c) => new THREE.Color(c).multiplyScalar(1.6)); // bright enough to bloom
  let nitro = false;

  function burn(dt: number) {
    if (nitro) {
      const sc = body.H;
      for (const side of [-1, 1]) {
        for (let i = 0; i < dt * 300; i++) {
          flames.add({
            p: new THREE.Vector3(side * 0.55, 0.25 + Math.random() * 0.15, 1.5 + Math.random() * 0.2).multiplyScalar(sc),
            v: new THREE.Vector3(side * Math.random() * 0.6, (Math.random() - 0.3) * 0.8, -3 - Math.random() * 3),
            color: fire[Math.floor(Math.random() * fire.length)]!, size: 0.2 * sc, life: 0.15 + Math.random() * 0.2, fall: 0, drag: 1,
          });
        }
      }
    }
    flames.update(dt);
  }

  function setHorse(def: HorseDef, gear: GearLevels = {}) {
    body.stats = def;
    body.resize(def.scale);
    horse.root.scale.setScalar(0.01 * def.scale);
    horse.root.position.y = -def.scale;
    horse.setLook(def, gear);
    wings.setHorse(def);
  }
  function setBoost(boost: Boost) {
    body.boost = boost;
  }
  function setNitro(on: boolean) {
    nitro = on;
  }
  body.pos.copy(world.spawn);
  setHorse(DEFAULT_HORSE);
  body.jolt.set(0, 0, 0);

  const ownsCamera = !camera.parent; // camera children only render when the camera is in the scene
  if (ownsCamera) scene.add(camera);
  const { fov: baseFov, near: baseNear } = camera;
  camera.near = Math.min(baseNear, 0.1);
  camera.updateProjectionMatrix();
  const { group: hands, arms } = buildArms();
  camera.add(hands);
  const held = createHeld(camera, arms);

  const listeners = new AbortController();
  const input = createInput(dom, listeners.signal);

  const visQuat = new THREE.Quaternion(), tgtQuat = new THREE.Quaternion(), basis = new THREE.Matrix4();
  const flip = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI); // camera looks down -z, horse faces +z
  const q = new THREE.Quaternion(), right = new THREE.Vector3(), ahead = new THREE.Vector3();
  const bob = new THREE.Vector3();
  const grips: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  let first = true;

  const speed = () => (body.surf ? Math.abs(body.s) : body.vel.length());

  function update(dt: number) {
    const { down, state } = input;
    const sprint = down('ShiftLeft', 'ShiftRight');
    const back = down('KeyS', 'ArrowDown');
    const throttle = Number(down('KeyW', 'ArrowUp') || (nitro && !back)) - Number(back);
    const steer = Number(down('KeyA', 'ArrowLeft')) - Number(down('KeyD', 'ArrowRight'));
    const turn = (steer * dt * 2 * body.boost.turn) / (1 + Math.abs(body.s) / 30) + state.yaw;
    const jump = body.surf !== null && performance.now() - state.jumpAt < JUMP_BUFFER;
    if (jump) state.jumpAt = -Infinity;
    state.yaw = 0;
    if (state.pitch > state.maxPitch) state.pitch = Math.max(state.maxPitch, state.pitch - 3 * dt);
    body.step(dt, { throttle, turn, sprint, jump, fly: down('Space') });
    wings.update(dt, body.surf === null, body.flying);
    const v = speed(), sc = body.H;
    const ph = horse.animate(dt, Math.min(v, EASE_SPEED), body.surf !== null), k = clamp(v / 8, 0, 1);

    // Steering shows at once; only surface changes are eased, so the mouse never feels laggy.
    right.crossVectors(body.up, body.fwd).normalize();
    tgtQuat.setFromRotationMatrix(basis.makeBasis(right, body.up, ahead.crossVectors(right, body.up)));
    if (first) visQuat.copy(tgtQuat);
    first = false;
    visQuat.multiply(q.setFromAxisAngle(Y, turn)).slerp(tgtQuat, 1 - Math.exp(-9 * Math.max(1, v / EASE_SPEED) ** 2 * dt));
    body.jolt.multiplyScalar(Math.exp(-8 * dt));
    rig.position.copy(body.pos).add(body.jolt);
    rig.quaternion.copy(visQuat);
    rig.updateMatrixWorld(true);

    // saddle camera with gallop bob / nod / sway
    camera.position.set(0, (1.25 + Math.sin(ph) * 0.06 * k) * sc, -0.25 * sc).applyQuaternion(visQuat).add(rig.position);
    camera.quaternion.copy(visQuat).multiply(flip)
      .multiply(q.setFromAxisAngle(X, state.pitch + Math.cos(ph) * 0.02 * k))
      .multiply(q.setFromAxisAngle(Z, Math.sin(ph + 1) * 0.012 * k));
    const fov = baseFov + 14 * clamp(v / 30, 0, 1) + (sprint && v > 5 ? 4 : 0) + (nitro ? 10 : 0);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-4 * dt));
      camera.updateProjectionMatrix();
    }
    for (const { arm, rest, turn: restTurn, side } of arms) {
      arm.position.set(rest.x, rest.y + Math.sin(ph + 0.7 + side * 0.2) * 0.018 * k, rest.z + Math.cos(ph + 0.7) * 0.022 * k);
      arm.quaternion.copy(restTurn);
    }
    const reins = held.update(dt, bob.set(0, Math.sin(ph + 0.7) * 0.012 * k, Math.cos(ph + 0.7) * 0.012 * k));
    camera.updateMatrixWorld(true);
    arms.forEach(({ grip }, i) => grip.getWorldPosition(grips[i]!));
    if (reins === 'left') grips[1].copy(grips[0]);
    // knotted on the neck while both hands are on the bow
    else if (reins === 'neck') grips.forEach((g, i) => rig.localToWorld(g.set(i ? -0.05 : 0.05, 0.74, 0.46).multiplyScalar(sc)));
    horse.dress(v, grips);
    burn(dt);
  }

  function hold(weapon: WeaponDef | null) {
    held.hold(weapon);
    input.state.maxPitch = weapon?.ranged ? AIM_UP : LOOK_UP;
  }

  function attack() {
    const { state } = input;
    if (!state.attack && performance.now() - state.attackAt > CLICK_BUFFER) return null;
    const muzzle = held.attack();
    if (muzzle) state.attackAt = -Infinity;
    return muzzle;
  }

  function dispose() {
    listeners.abort();
    held.dispose();
    if (input.locked()) document.exitPointerLock();
    horse.dispose();
    flames.dispose();
    rig.removeFromParent();
    hands.removeFromParent();
    hands.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
    });
    camera.fov = baseFov;
    camera.near = baseNear;
    camera.updateProjectionMatrix();
    if (ownsCamera) camera.removeFromParent();
  }

  return { pos: body.pos, vel: body.vel, up: body.up, speed, stamina: () => body.stamina, grounded: () => body.surf !== null, launch: body.launch, dash: body.dash, setHorse, setBoost, wantsNitro: () => input.down('KeyQ'), setNitro, hold, attack, update, dispose };
}
