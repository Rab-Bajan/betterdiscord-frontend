// Renderer, loop, hit test and floating reward texts. One instance per mounted view.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RIDER_QUALITY_KEY } from '../../../../config/storageKeys';
import { createWorld } from './world';
import { createPedestrians } from './peds';
import { createPlayer } from './player';
import { fmt, horseById, loadSave, tryBuy, writeSave } from './shop';
import type { HorseDef, Peds, Player, World } from '../types';

export type RiderQuality = 'low' | 'high';
export type RiderPhase = 'loading' | 'error' | 'ready' | 'playing' | 'paused' | 'shop';

export interface RiderState {
  phase: RiderPhase;
  error: string;
  money: number;
  owned: readonly string[];
  current: string;
  kmh: number;
  /** Multiplier of the running combo, 0 when none. */
  combo: number;
  /** Grows with every hit, to restart HUD animations. */
  hits: number;
  quality: RiderQuality;
}

const loadQuality = (): RiderQuality => {
  try { return localStorage.getItem(RIDER_QUALITY_KEY) === 'low' ? 'low' : 'high'; } catch { return 'high'; }
};

const COMBO_SECONDS = 3;
const FLOATER_SECONDS = 1.4;

export class RiderGame {
  #host: HTMLElement;
  #floaterLayer: HTMLElement;
  #renderer: THREE.WebGLRenderer;
  #scene = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(70, 1, 0.05, 2500);
  #composer: EffectComposer | null = null;
  #passes: { dispose(): void }[] = [];
  #resizer: ResizeObserver;
  #clock = new THREE.Clock();
  #world: World | null = null;
  #peds: Peds | null = null;
  #player: Player | null = null;
  #save = loadSave();
  #listeners = new Set<() => void>();
  #floaters: { el: HTMLElement; pos: THREE.Vector3; t: number }[] = [];
  #projected = new THREE.Vector3();
  #time = 0;
  #lastHit = -Infinity;
  #locked = false;
  #destroyed = false;
  #state: RiderState;

  /** `host` receives the canvas and defines its size. Throws if WebGL is unavailable. */
  constructor(host: HTMLElement, floaterLayer: HTMLElement) {
    this.#host = host;
    this.#floaterLayer = floaterLayer;
    this.#state = {
      phase: 'loading', error: '', money: this.#save.money, owned: [...this.#save.owned],
      current: this.#save.current, kmh: 0, combo: 0, hits: 0, quality: loadQuality(),
    };
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'block';
    host.appendChild(renderer.domElement);
    this.#renderer = renderer;
    this.#scene.add(this.#camera); // the player parents hands and reins to it
    this.#resizer = new ResizeObserver(() => this.#resize());
    this.#resizer.observe(host);
    window.addEventListener('keydown', this.#onKey);
    document.addEventListener('pointerlockchange', this.#onLockChange);
    document.addEventListener('visibilitychange', this.#onVisibility);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  getSnapshot = (): RiderState => this.#state;

  async start(): Promise<void> {
    try {
      this.#world = createWorld(this.#scene);
      this.#peds = createPedestrians(this.#scene, this.#world, 60);
      const player = await createPlayer(this.#scene, this.#camera, this.#world, this.#renderer.domElement);
      if (this.#destroyed) { player.dispose(); return; }
      this.#player = player;
      player.setHorse(horseById(this.#save.current));
      player.update(0); // seats the camera, so the start screen shows the ride and not the inside of the saddle
      this.#applyQuality();
      this.#renderer.setAnimationLoop(this.#frame);
      this.#set({ phase: 'ready' });
    } catch (err) {
      if (this.#destroyed) return;
      console.error(err);
      this.#set({ phase: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }

  /** Start or resume riding. Must run inside a user gesture for the pointer lock. */
  play(): void {
    if (!this.#player) return;
    // A button that keeps the focus would be pressed again by Space, the jump key.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.#set({ phase: 'playing' });
    // Without a lock (refused, or re-requested too soon after Esc) the game still runs; a canvas click retries.
    this.#renderer.domElement.requestPointerLock()?.catch(() => {});
  }

  openShop(): void {
    if (this.#state.phase !== 'playing' && this.#state.phase !== 'paused') return;
    this.#set({ phase: 'shop' });
    this.#unlock();
  }

  closeShop(): void {
    if (this.#state.phase === 'shop') this.play();
  }

  buy(horse: HorseDef): void {
    if (!this.#player || tryBuy(this.#save, horse) === 'poor') return;
    this.#player.setHorse(horse);
    this.#set({ money: this.#save.money, owned: [...this.#save.owned], current: this.#save.current });
  }

  setQuality(quality: RiderQuality): void {
    try { localStorage.setItem(RIDER_QUALITY_KEY, quality); } catch { /* storage full or disabled */ }
    this.#set({ quality });
    this.#applyQuality();
  }

  destroy(): void {
    this.#destroyed = true;
    this.#renderer.setAnimationLoop(null);
    this.#resizer.disconnect();
    window.removeEventListener('keydown', this.#onKey);
    document.removeEventListener('pointerlockchange', this.#onLockChange);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#unlock();
    this.#player?.dispose();
    this.#peds?.dispose();
    this.#world?.dispose();
    this.#disposeComposer();
    this.#renderer.dispose();
    this.#renderer.forceContextLoss();
    this.#renderer.domElement.remove();
    this.#floaterLayer.replaceChildren();
    this.#listeners.clear();
  }

  #set(patch: Partial<RiderState>): void {
    this.#state = { ...this.#state, ...patch };
    this.#listeners.forEach((l) => l());
  }

  #unlock(): void {
    if (document.pointerLockElement === this.#renderer.domElement) document.exitPointerLock();
  }

  #onKey = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    // Leave keys alone when focus is in a chat input, modal or anything else outside the game.
    const target = e.target as Node;
    if (target !== document.body && !this.#host.parentElement?.contains(target)) return;
    const { phase } = this.#state;
    if (e.code === 'KeyE') {
      if (phase === 'shop') this.closeShop();
      else this.openShop();
    } else if (e.code === 'Escape' && phase === 'shop') {
      this.#set({ phase: 'paused' });
    } else if (e.code === 'Escape' && phase === 'playing') {
      this.#set({ phase: 'paused' }); // only reaches us when the pointer is not locked
    }
  };

  #onLockChange = (): void => {
    const locked = document.pointerLockElement === this.#renderer.domElement;
    if (this.#locked && !locked && this.#state.phase === 'playing') this.#set({ phase: 'paused' });
    this.#locked = locked;
  };

  #onVisibility = (): void => {
    if (!document.hidden || this.#state.phase !== 'playing') return;
    this.#set({ phase: 'paused' });
    this.#unlock();
  };

  #applyQuality(): void {
    const high = this.#state.quality === 'high';
    const shadowSize = high ? 4096 : 1024;
    this.#scene.traverse((o) => {
      // Trees, cars, street furniture and people are half of all triangles and draw calls again in the shadow pass.
      if (o instanceof THREE.InstancedMesh) o.castShadow = high;
      if (!(o instanceof THREE.DirectionalLight) || o.shadow.mapSize.x === shadowSize) return;
      o.shadow.mapSize.set(shadowSize, shadowSize);
      o.shadow.map?.dispose();
      o.shadow.map = null;
    });
    this.#disposeComposer();
    if (high) {
      // MSAA on the HDR target instead of an extra SMAA pass; OutputPass does ACES + sRGB.
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(this.#renderer, target);
      const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.5, 1.1);
      const output = new OutputPass();
      composer.addPass(new RenderPass(this.#scene, this.#camera));
      composer.addPass(bloom);
      composer.addPass(output);
      this.#composer = composer;
      this.#passes = [bloom, output];
    }
    this.#resize();
  }

  #disposeComposer(): void {
    this.#passes.forEach((p) => p.dispose());
    this.#passes = [];
    this.#composer?.dispose();
    this.#composer = null;
  }

  #resize(): void {
    const { clientWidth: w, clientHeight: h } = this.#host;
    if (!w || !h) return;
    const ratio = this.#state.quality === 'high' ? Math.min(window.devicePixelRatio, 1.5) : 1;
    this.#camera.aspect = w / h;
    this.#camera.updateProjectionMatrix();
    this.#renderer.setPixelRatio(ratio);
    this.#renderer.setSize(w, h);
    this.#composer?.setPixelRatio(ratio);
    this.#composer?.setSize(w, h);
  }

  #frame = (): void => {
    const dt = Math.min(this.#clock.getDelta(), 0.05);
    const player = this.#player;
    const peds = this.#peds;
    if (!player || !peds) return;
    this.#world?.update(dt);
    if (this.#state.phase === 'playing') {
      this.#time += dt; // game time, so a pause does not eat the combo window
      peds.update(dt);
      player.update(dt);
      this.#hitTest(player, peds);
      const kmh = Math.round(player.speed() * 3.6);
      const combo = this.#time - this.#lastHit > COMBO_SECONDS ? 0 : this.#state.combo;
      if (kmh !== this.#state.kmh || combo !== this.#state.combo) this.#set({ kmh, combo });
    }
    this.#updateFloaters(dt);
    if (this.#composer) this.#composer.render(dt);
    else this.#renderer.render(this.#scene, this.#camera);
  };

  #hitTest(player: Player, peds: Peds): void {
    const speed = player.speed();
    if (speed <= 3) return;
    const reach = 1.3 * horseById(this.#save.current).scale;
    for (const ped of peds.list) {
      if (!ped.alive) continue;
      // Ground-plane distance plus a height gate, so riding a roof or wall does not hit people below.
      const dx = player.pos.x - ped.pos.x;
      const dz = player.pos.z - ped.pos.z;
      if (Math.abs(player.pos.y - ped.pos.y) > 3 || Math.hypot(dx, dz) >= ped.radius + reach) continue;
      ped.knock(player.vel.clone());
      const combo = this.#time - this.#lastHit <= COMBO_SECONDS ? Math.min(this.#state.combo + 1, 3) : 1;
      this.#lastHit = this.#time;
      const reward = Math.round(50 + speed * 12) * combo;
      this.#save.money += reward;
      writeSave(this.#save);
      this.#set({ money: this.#save.money, combo, hits: this.#state.hits + 1 });
      this.#addFloater(ped.pos, `+${fmt(reward)}`, combo);
    }
  }

  #addFloater(pos: THREE.Vector3, text: string, combo: number): void {
    const el = document.createElement('div');
    el.className = `rider-floater rider-floater-${combo}`;
    el.textContent = text;
    el.style.opacity = '0';
    this.#floaterLayer.appendChild(el);
    this.#floaters.push({ el, pos: pos.clone().setY(pos.y + 2), t: 0 });
  }

  #updateFloaters(dt: number): void {
    const { clientWidth: w, clientHeight: h } = this.#host;
    this.#floaters = this.#floaters.filter((f) => {
      f.t += dt;
      f.pos.y += dt * 1.2;
      if (f.t > FLOATER_SECONDS) { f.el.remove(); return false; }
      const p = this.#projected.copy(f.pos).project(this.#camera);
      const behind = p.z > 1;
      f.el.style.opacity = behind ? '0' : String(Math.min(1, (FLOATER_SECONDS - f.t) / 0.5));
      f.el.style.left = `${((p.x + 1) / 2) * w}px`;
      f.el.style.top = `${((1 - p.y) / 2) * h}px`;
      f.el.style.transform = `translate(-50%,-50%) scale(${1 + Math.max(0, 0.25 - f.t) * 2})`;
      return true;
    });
  }
}
