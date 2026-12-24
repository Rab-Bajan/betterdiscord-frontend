// Renderer, loop, hit test and floating reward texts. One instance per mounted view.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RIDER_QUALITY_KEY, RIDER_STATS_KEY } from '../../../../config/storageKeys';
import { createWorld } from './world';
import { createPedestrians } from './peds';
import { PLANE_HALF, createPlanes } from './planes';
import type { Planes } from './planes';
import { createPlayer } from './player';
import { CAR_HALF } from './cars';
import type { Car } from './cars';
import { ABILITIES, CHARGE_REACH, DASH_SPEED, FIRE_RADIUS, FIRE_RANGE, SHOCKWAVE, STOMP, STOMP_DIVE, STOMP_HOP, TOWER_JUMP, createAbilities, createTrail } from './abilities';
import type { Blast } from './abilities';
import { createAbilityFx } from './abilityFx';
import { NO_BOOST, TOP_SPEED, mixBoosts } from './boost';
import { buyGear, canShoveCars, carPay, gearBoost } from './gear';
import type { GearId } from './gear';
import { buyIngredient, cook, eat, mealBoost } from './kitchen';
import type { IngredientId, Meal, Recipe } from './kitchen';
import { REFILL, buyNitro, createNitro, nitroBoost, type NitroPart } from './nitro';
import { LAB_STATS, abilityUnlocked, labBoost, labLevel, research, rollSample, startResearch } from './lab';
import type { LabStat, SampleKind } from './lab';
import { WEAPONS, emptySave, fmt, horseById, loadSave, tryBuy, tryBuyWeapon, writeSave } from './shop';
import type { RiderSave } from './shop';
import { createWeapons, inSplash } from './weapons';
import type { Building, HorseDef, Peds, Player, Target, WeaponDef } from '../types';

export type RiderQuality = 'low' | 'high';
export type RiderPhase = 'loading' | 'error' | 'ready' | 'playing' | 'paused' | 'shop';

export interface RiderState extends RiderSave {
  phase: RiderPhase;
  error: string;
  kmh: number;
  /** 0..1 in steps of 0.02, for flying. */
  stamina: number;
  /** 0..1 in steps of 0.02, what is left in the tank. */
  nitroLevel: number;
  /** 1..0 in steps of 0.02, until the super ability can be used again. */
  cooldown: number;
  /** The super ability is in effect. */
  abilityActive: boolean;
  /** Multiplier of the running combo, 0 when none. */
  combo: number;
  /** Grows with every hit, to restart HUD animations. */
  hits: number;
  /** Short message to the rider, '' when none. */
  hint: string;
  quality: RiderQuality;
  /** Frame rate readout, null when switched off. */
  stats: RiderStats | null;
  map: RiderMapSize;
}

export const initialState = (): RiderState => ({ ...emptySave(), phase: 'loading', error: '', kmh: 0, stamina: 1, nitroLevel: 1, cooldown: 0, abilityActive: false, combo: 0, hits: 0, hint: '', quality: 'high', stats: null, map: 'small' });

/** The M key steps through these in order. */
const MAP_SIZES = ['small', 'large', 'off'] as const;
export type RiderMapSize = (typeof MAP_SIZES)[number];
/** What the minimap draws; `heading` is the view along the ground, `planes` those still flying. */
export interface MapView { half: number; buildings: readonly Building[]; pos: THREE.Vector3; heading: THREE.Vector3; planes: readonly THREE.Vector3[] }

export interface RiderStats { fps: number; calls: number; triangles: number }

const NO_STATS: RiderStats = { fps: 0, calls: 0, triangles: 0 };
const loadStats = (): RiderStats | null => {
  try { return localStorage.getItem(RIDER_STATS_KEY) === '1' ? NO_STATS : null; } catch { return null; }
};

const loadQuality = (): RiderQuality => {
  try { return localStorage.getItem(RIDER_QUALITY_KEY) === 'low' ? 'low' : 'high'; } catch { return 'high'; }
};

const COMBO_SECONDS = 3;
const FLOATER_SECONDS = 1.4;
const HINT_SECONDS = 3;
const HINT_EVERY = 10;
const SAVE_EVERY = 10; // s of riding, for the meal and the research
const PED_HALF = new THREE.Vector3(0.35, 0.92, 0.35);
const CAR_BONUS = 450; // what a car pays over a pedestrian
const PLANE_BONUS = 4700; // what a plane pays over a pedestrian
const PLANE_FUSE = 6;
const CAR_THROW = 15; // m/s, the highest a hit throws a car
const FIRE_PAY = 150, FIRE_PUSH = 6;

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
  #world: ReturnType<typeof createWorld> | null = null;
  #peds: Peds | null = null;
  #planes: Planes | null = null;
  #planeTargets: Target[] = [];
  #player: Player | null = null;
  #weapons: ReturnType<typeof createWeapons> | null = null;
  #solids: Building[] = [];
  #hittable: Target[] = [];
  #fx: ReturnType<typeof createAbilityFx> | null = null;
  #abilities = createAbilities();
  #trail = createTrail();
  #save = loadSave();
  #nitro = createNitro(this.#save.nitro);
  #boost = NO_BOOST;
  #listeners = new Set<() => void>();
  #floaters: { el: HTMLElement; at: THREE.Vector3; lift: number; t: number }[] = [];
  #projected = new THREE.Vector3();
  #heading = new THREE.Vector3(0, 0, 1);
  #time = 0;
  #lastHit = -Infinity;
  #hintAt = -Infinity;
  #carHintAt = -Infinity;
  #locked = false;
  #destroyed = false;
  #statsAt = 0;
  #statsFrames = 0;
  #state: RiderState;

  /** `host` receives the canvas and defines its size. Throws if WebGL is unavailable. */
  constructor(host: HTMLElement, floaterLayer: HTMLElement) {
    this.#host = host;
    this.#floaterLayer = floaterLayer;
    this.#state = { ...initialState(), ...structuredClone(this.#save), quality: loadQuality(), stats: loadStats() };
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
      const solids = this.#solids = [...this.#world.buildings, ...this.#world.scenery];
      this.#planes = createPlanes(this.#scene, solids, this.#world.half);
      this.#planeTargets = this.#planes.list.map((plane): Target => ({
        pos: plane.pos, half: PLANE_HALF, fuse: PLANE_FUSE,
        get rot() { return plane.rot; },
        get live() { return plane.state === 'flying'; },
        hit: (push, pay) => { plane.knock(push); this.#reward(pay + PLANE_BONUS, plane.pos, 'plane'); },
      }));
      this.#hittable = this.#targets(this.#peds, this.#world.cars.list);
      this.#weapons = createWeapons(this.#scene, solids, this.#hittable);
      this.#fx = createAbilityFx(this.#scene);
      player.hold(this.#heldWeapon());
      this.#horseChanged();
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
    this.#abilities.stop(); // it belongs to the horse just left
    this.#trail.clear();
    this.#horseChanged();
    this.#player.dash(0, 0); // after the change, so the speed falls to what the new horse can do
    this.#saved({ hint: '' });
  }

  /** Buys the next level for the current horse. */
  buyGear(id: GearId): void {
    if (!this.#player || !buyGear(this.#save, this.#save.current, id)) return;
    this.#horseChanged();
    this.#saved({ hint: '' });
  }

  buyWeapon(weapon: WeaponDef): void {
    if (tryBuyWeapon(this.#save, weapon) !== 'poor') this.#weaponChanged();
  }

  buyIngredient(id: IngredientId): void {
    if (buyIngredient(this.#save, id)) this.#saved({ hint: '' });
  }

  /** Feeds the horse; `accuracy` 0..1 is how well it was stirred. Null when something is missing. */
  cook(recipe: Recipe, accuracy: number): Meal | null {
    if (!cook(this.#save, recipe, accuracy)) return null;
    this.#refreshBoost();
    this.#saved({ hint: '' });
    return this.#state.kitchen.meal;
  }

  buyNitro(part: NitroPart): void {
    if (buyNitro(this.#save, part)) this.#saved({ hint: '' });
  }

  /** Researches the next level for the current horse. */
  research(stat: LabStat): void {
    if (startResearch(this.#save, this.#save.current, stat)) this.#saved({ hint: '' });
  }

  setQuality(quality: RiderQuality): void {
    try { localStorage.setItem(RIDER_QUALITY_KEY, quality); } catch { /* storage full or disabled */ }
    this.#set({ quality });
    this.#applyQuality();
  }

  toggleStats(): void {
    const stats = this.#state.stats ? null : NO_STATS;
    this.#statsAt = performance.now(); // the counters ran on while it was off
    this.#statsFrames = 0;
    try { localStorage.setItem(RIDER_STATS_KEY, stats ? '1' : '0'); } catch { /* storage full or disabled */ }
    this.#set({ stats });
  }

  /** Live positions for the minimap; null while loading. */
  mapView(): MapView | null {
    if (!this.#world || !this.#player || !this.#planes) return null;
    const look = this.#camera.getWorldDirection(new THREE.Vector3()).setY(0);
    if (look.length() > 0.2) this.#heading.copy(look).normalize(); // straight up a wall it has no direction: keep the last
    return {
      half: this.#world.half, buildings: this.#world.buildings, pos: this.#player.pos, heading: this.#heading,
      planes: this.#planes.list.filter((p) => p.state === 'flying').map((p) => p.pos),
    };
  }

  destroy(): void {
    this.#destroyed = true;
    if (this.#state.phase === 'playing') writeSave(this.#save); // the time left of the meal and the research
    this.#renderer.setAnimationLoop(null);
    this.#resizer.disconnect();
    window.removeEventListener('keydown', this.#onKey);
    document.removeEventListener('pointerlockchange', this.#onLockChange);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#unlock();
    this.#weapons?.dispose();
    this.#fx?.dispose();
    this.#planes?.dispose();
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
    if (this.#state.phase === 'playing' && patch.phase && patch.phase !== 'playing') writeSave(this.#save); // the time left of the meal and the research
    this.#state = { ...this.#state, ...patch };
    this.#listeners.forEach((l) => l());
  }

  /** Stores the save after a change and shows it in the state. */
  #saved(patch: Partial<RiderState>): void {
    writeSave(this.#save);
    this.#set({ ...structuredClone(this.#save), ...patch });
  }

  #horseChanged(): void {
    const { current, gear } = this.#save;
    this.#player?.setHorse(horseById(current), gear[current]);
    this.#refreshBoost();
  }

  /** Call when anything a bonus depends on changes. */
  #refreshBoost(): void {
    this.#boost = mixBoosts(
      // one source per line
      gearBoost(this.#save.gear[this.#save.current]),
      mealBoost(this.#save.kitchen),
      this.#nitro.active ? nitroBoost(this.#save.nitro) : {},
      labBoost(this.#save, this.#save.current),
      this.#abilities.boost(),
    );
    this.#player?.setBoost(this.#boost);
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
    if (e.code === 'F3') {
      e.preventDefault(); // the browser's "find next"
      this.toggleStats();
    } else if (e.code === 'KeyE') {
      if (phase === 'shop') this.closeShop();
      else this.openShop();
    } else if (phase === 'playing' && e.code === 'KeyM') {
      this.#set({ map: MAP_SIZES[(MAP_SIZES.indexOf(this.#state.map) + 1) % MAP_SIZES.length]! });
    } else if (phase === 'playing' && /^Digit[1-3]$/.test(e.code)) {
      this.#switchWeapon(WEAPONS[Number(e.code.slice(5)) - 1]!);
    } else if (phase === 'playing' && e.code === 'KeyR') {
      this.#useAbility();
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

  #heldWeapon(): WeaponDef | null {
    return WEAPONS.find((w) => w.id === this.#save.weapon) ?? null;
  }

  #weaponChanged(): void {
    this.#player?.hold(this.#heldWeapon());
    this.#saved({ hint: '' });
  }

  /** Takes an owned weapon in hand; the one already in hand is put away. */
  #switchWeapon({ id, name }: WeaponDef): void {
    if (!this.#save.weapons.includes(id)) {
      this.#hint(`${name}: előbb vedd meg az istállóban (E)!`);
      return;
    }
    this.#save.weapon = this.#save.weapon === id ? null : id;
    this.#weaponChanged();
  }

  #useAbility(): void {
    const player = this.#player!, { current } = this.#save, ability = ABILITIES[current]!;
    if (!abilityUnlocked(this.#save, current)) {
      this.#hint(`${ability.name}: fejezd be ${horseById(current).name} DNS-kutatását a laborban (E)!`);
      return;
    }
    if (!this.#abilities.use(current)) return;
    if (current === 'diosgyor') this.#blast(SHOCKWAVE);
    else this.#ring(4);
    if (current === 'szinva') player.dash(DASH_SPEED, ability.seconds);
    else if (current === 'bukk') player.dash(TOP_SPEED, ability.seconds);
    else if (current === 'avas') player.launch(TOWER_JUMP);
    else if (current === 'hamor') player.launch(player.grounded() ? STOMP_HOP : -STOMP_DIVE); // hits when it lands
    else if (current === 'tapolca') this.#nitro.fill();
    this.#refreshBoost();
  }

  #feet(): THREE.Vector3 {
    const { pos, up } = this.#player!;
    return pos.clone().addScaledVector(up, -horseById(this.#save.current).scale);
  }

  #ring(radius: number): void {
    this.#fx?.burst(this.#feet(), this.#player!.up, radius, ABILITIES[this.#save.current]!.color);
  }

  /** Hits everything around the horse that no wall shields. */
  #blast({ radius, push, lift, pay }: Blast): void {
    const { pos } = this.#player!;
    this.#ring(radius);
    for (const target of inSplash(this.#hittable, this.#solids, pos, radius)) {
      target.hit(target.pos.clone().sub(pos).setY(0).setLength(push).setY(lift), pay);
    }
  }

  /** The parts of a running ability that act every frame. */
  #runAbility(dt: number, player: Player): void {
    const { active } = this.#abilities;
    if (active === 'hamor' && player.grounded()) {
      this.#abilities.stop();
      this.#blast(STOMP);
    }
    const feet = active === 'garadna' ? this.#feet() : null;
    this.#trail.update(dt, feet);
    const { fires } = this.#trail;
    if (fires.length) {
      const near = this.#hittable.filter((o) => o.live && o.pos.distanceTo(player.pos) < FIRE_RANGE);
      for (const { pos } of fires) {
        for (const target of inSplash(near, [], pos, FIRE_RADIUS)) target.hit(target.pos.clone().sub(pos).setY(0).setLength(FIRE_PUSH).setY(FIRE_PUSH), FIRE_PAY);
      }
      this.#fx?.burn(dt, fires, feet && { feet, vel: player.vel });
    }
    this.#fx?.update(dt);
  }

  #hint(hint: string): void {
    this.#hintAt = this.#time;
    this.#set({ hint });
  }

  #applyQuality(): void {
    const high = this.#state.quality === 'high';
    if (this.#world) this.#camera.far = this.#world.setDetail(high);
    this.#weapons?.setDetail(high);
    this.#planes?.setDetail(high);
    this.#fx?.setDetail(high);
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
      if (this.#abilities.update(dt)) this.#refreshBoost();
      const worldDt = dt * this.#abilities.worldTime;
      peds.update(worldDt);
      this.#eat(dt);
      const burning = this.#nitro.active;
      if (this.#nitro.update(dt, player.wantsNitro()) !== burning) {
        player.setNitro(!burning);
        this.#refreshBoost();
      }
      this.#research(dt);
      player.update(dt);
      this.#world?.cars.update(worldDt, player.pos);
      this.#planes?.update(worldDt, player.pos);
      this.#hitTest(player, peds);
      this.#runAbility(dt, player);
      const muzzle = player.attack();
      if (muzzle && this.#save.weapon) this.#weapons?.fire(this.#save.weapon, this.#camera, muzzle, player.vel);
      this.#weapons?.update(dt, this.#camera, player.vel);
      if (this.#state.hint && this.#time - this.#hintAt > HINT_SECONDS) this.#set({ hint: '' });
      const kmh = Math.round(player.speed() * 3.6);
      const combo = this.#time - this.#lastHit > COMBO_SECONDS * this.#boost.combo ? 0 : this.#state.combo;
      const stamina = Math.round(player.stamina() * 50) / 50;
      const nitroLevel = Math.round(this.#nitro.level * 50) / 50;
      const cooldown = Math.ceil(this.#abilities.cooldown * 50) / 50; // 0 only when it is ready
      const abilityActive = this.#abilities.active !== null;
      if (kmh !== this.#state.kmh || combo !== this.#state.combo || stamina !== this.#state.stamina || nitroLevel !== this.#state.nitroLevel
        || cooldown !== this.#state.cooldown || abilityActive !== this.#state.abilityActive) {
        this.#set({ kmh, combo, stamina, nitroLevel, cooldown, abilityActive });
      }
    }
    this.#updateFloaters(dt);
    if (this.#state.stats) this.#updateStats();
    if (this.#composer) this.#composer.render(dt);
    else this.#renderer.render(this.#scene, this.#camera);
  };

  /** The meal wears off while riding; the HUD follows it by the second, the save every few. */
  #eat(dt: number): void {
    const { kitchen } = this.#save;
    if (eat(kitchen, dt)) {
      this.#refreshBoost();
      this.#hint('Elfogyott az étel hatása. Főzz újat a konyhában (E)!');
      this.#saved({});
      return;
    }
    const second = Math.ceil(kitchen.meal?.left ?? 0);
    if (second === Math.ceil(this.#state.kitchen.meal?.left ?? 0)) return;
    if (second % SAVE_EVERY) this.#set({ kitchen: structuredClone(kitchen) });
    else this.#saved({});
  }

  /** Research advances while riding, on any horse. */
  #research(dt: number): void {
    const { lab } = this.#save;
    const done = research(lab, dt);
    if (done) {
      const { horse, stat } = done, { name } = horseById(horse);
      this.#refreshBoost();
      this.#hint(abilityUnlocked(this.#save, horse)
        ? `${name} minden DNS-kutatása kész, a szuperképessége feloldva!`
        : `Kész a kutatás: ${name}, ${LAB_STATS.find((s) => s.id === stat)!.name.toLowerCase()} ${labLevel(lab, horse, stat)}. szint!`);
      this.#saved({});
      return;
    }
    const second = Math.ceil(lab.job?.left ?? 0);
    if (second === Math.ceil(this.#state.lab.job?.left ?? 0)) return;
    if (second % SAVE_EVERY) this.#set({ lab: structuredClone(lab) });
    else this.#saved({});
  }

  /** Runs before a frame is drawn, so the counters still hold the whole previous frame, all passes included. */
  #updateStats(): void {
    const { info } = this.#renderer, now = performance.now(), ms = now - this.#statsAt;
    this.#statsFrames++;
    if (ms >= 500) {
      const { calls, triangles } = info.render;
      this.#set({ stats: { fps: Math.round((this.#statsFrames * 1000) / ms), calls, triangles } });
      this.#statsAt = now;
      this.#statsFrames = 0;
    }
    info.autoReset = false;
    info.reset();
  }

  /** Everything weapons can hit. A new kind of target only has to be added here. */
  #targets(peds: Peds, cars: readonly Car[]): Target[] {
    return [
      ...peds.list.map((ped): Target => ({
        pos: ped.pos, half: PED_HALF, rot: 0,
        get live() { return ped.alive; },
        hit: (push, pay) => { ped.knock(push); this.#reward(pay, ped.pos, 'ped'); },
      })),
      ...cars.map((car): Target => ({
        pos: car.pos, half: CAR_HALF,
        get rot() { return car.rot; },
        get live() { return car.parked; },
        hit: (push, pay) => { this.#knockCar(car, push, pay + CAR_BONUS); },
      })),
      ...this.#planeTargets,
    ];
  }

  /** Only some horses may shove cars, by riding or by weapon; the others get a hint. */
  #knockCar(car: Car, vel: THREE.Vector3, pay: number): boolean {
    const { current, gear } = this.#save;
    if (!canShoveCars(current, gear[current])) {
      if (this.#time - this.#carHintAt > HINT_EVERY) {
        this.#carHintAt = this.#time;
        this.#hint('Autót fellökni csak Diósgyőr vagy jobb ló tud, meg Tapolca páncélban!');
      }
      return false;
    }
    this.#world!.cars.knock(car, this.#player!.pos, vel);
    car.vel.y = THREE.MathUtils.clamp(vel.y, car.vel.y, CAR_THROW);
    this.#reward(pay * carPay(gear[current]), car.pos, 'car');
    return true;
  }

  #hitTest(player: Player, peds: Peds): void {
    const speed = player.speed();
    if (speed <= 3) return;
    const horse = horseById(this.#save.current);
    const wide = this.#abilities.active === 'bukk' ? CHARGE_REACH : 1;
    const reach = 1.3 * horse.scale * wide;
    for (const ped of peds.list) {
      if (!ped.alive) continue;
      // Ground-plane distance plus a height gate, so riding a roof or wall does not hit people below.
      const dx = player.pos.x - ped.pos.x;
      const dz = player.pos.z - ped.pos.z;
      if (Math.abs(player.pos.y - ped.pos.y) > 3 || Math.hypot(dx, dz) >= ped.radius + reach) continue;
      ped.knock(player.vel.clone());
      this.#reward(50 + speed * 12, ped.pos, 'ped');
    }
    for (const plane of inSplash(this.#planeTargets, [], player.pos, reach)) plane.hit(player.vel, 50 + speed * 12); // rammed
    const cars = this.#world?.cars;
    if (!cars) return;
    // the nose, not the body centre, meets the car
    for (const car of cars.touching(player.pos, horse.scale, 1.6 * horse.scale * wide)) {
      if (!this.#knockCar(car, player.vel, 50 + CAR_BONUS + speed * 12)) return;
    }
  }

  /** Pays for a hit, growing the combo if the last one was recent; it refills nitro and may drop a DNA sample. */
  #reward(base: number, at: THREE.Vector3, kind: SampleKind): void {
    this.#nitro.refill(REFILL[kind]);
    const combo = this.#time - this.#lastHit <= COMBO_SECONDS * this.#boost.combo ? Math.min(this.#state.combo + 1, 3) : 1;
    this.#lastHit = this.#time;
    const reward = Math.round(base * this.#boost.pay) * combo;
    this.#save.money += reward;
    const sample = rollSample(kind);
    if (sample) this.#save.lab.samples++;
    this.#saved({ combo, hits: this.#state.hits + 1 });
    this.#addFloater(at, `+${fmt(reward)}${sample ? ' · +1 DNS' : ''}`, combo);
  }

  /** `at` is the live position of what was hit, so the text follows it. */
  #addFloater(at: THREE.Vector3, text: string, combo: number): void {
    const el = document.createElement('div');
    el.className = `rider-floater rider-floater-${combo}`;
    el.textContent = text;
    el.style.opacity = '0';
    this.#floaterLayer.appendChild(el);
    this.#floaters.push({ el, at, lift: 2, t: 0 });
  }

  #updateFloaters(dt: number): void {
    const { clientWidth: w, clientHeight: h } = this.#host;
    this.#floaters = this.#floaters.filter((f) => {
      f.t += dt;
      f.lift += dt * 1.2;
      if (f.t > FLOATER_SECONDS) { f.el.remove(); return false; }
      const p = this.#projected.copy(f.at);
      p.y += f.lift;
      p.project(this.#camera);
      const behind = p.z > 1;
      f.el.style.opacity = behind ? '0' : String(Math.min(1, (FLOATER_SECONDS - f.t) / 0.5));
      // Kept inside the view: what was just hit is often right under the rider.
      const half = Math.min(w / 2, (f.el.offsetWidth || 0) / 2); // long texts stay whole on narrow screens
      f.el.style.left = `${THREE.MathUtils.clamp(((p.x + 1) / 2) * w, Math.max(0.15 * w, half), Math.min(0.85 * w, w - half))}px`;
      f.el.style.top = `${THREE.MathUtils.clamp((1 - p.y) / 2, 0.22, 0.66) * h}px`;
      f.el.style.transform = `translate(-50%,-50%) scale(${1 + Math.max(0, 0.25 - f.t) * 2})`;
      return true;
    });
  }
}
