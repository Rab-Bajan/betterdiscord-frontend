// Távoli játékosok: csontvázas munkásfigurák (137/138) névtáblával, interpolált pózzal.
import * as THREE from 'three';
import { AvatarRig, animPair } from './avatarRig';
import { InterpolationBuffer, type PoseSample } from '../net/interpolation';
import { RemoteToolProps, type PropHolder } from '../tools/RemoteToolProps';
import type { PlayerAnimState, PlayerSnapshot } from '../../types';

/**
 * Draw calls of one figure: one skinned vertex-coloured mesh + the name tag sprite (one shadow caster).
 * Held tools are drawn for all figures together (REMOTE_PROP_DRAW_CALLS).
 */
export const FIGURE_DRAW_CALLS = 2;
export const FIGURE_SHADOW_CASTERS = 1;

export interface RadarPin {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly color: string;
}

function avatarHex(avatarColor: string): number {
  const color = new THREE.Color(0xff7a1a);
  try {
    color.setStyle(avatarColor);
  } catch {
    color.setHex(0xff7a1a);
  }
  return color.getHex();
}

/** Name tag sprite; the canvas texture and sprite material are owned per player. */
function createNameTag(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(9, 10, 24, 0.78)';
    g.beginPath();
    g.roundRect(4, 8, 248, 48, 14);
    g.fill();
    g.fillStyle = '#E2E8F0';
    g.font = '600 26px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name.length > 18 ? `${name.slice(0, 17)}…` : name, 128, 33, 236);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
  sprite.scale.set(1.6, 0.4, 1);
  sprite.position.y = 2.2;
  return sprite;
}

class RemoteFigure {
  readonly group = new THREE.Group();
  readonly buffer = new InterpolationBuffer();
  readonly rig: AvatarRig;
  readonly #tag: THREE.Sprite;
  state: PlayerAnimState;
  tool: number;
  /** Smoothed interpolated ground speed (m/s): it picks the legs' clip (138). */
  speed = 0;

  constructor(readonly snapshot: PlayerSnapshot, serverTime: number) {
    this.rig = new AvatarRig(avatarHex(snapshot.avatarColor));
    this.#tag = createNameTag(snapshot.username);
    this.group.add(this.rig.mesh, this.#tag);
    this.group.name = `player-${snapshot.id}`;
    this.state = snapshot.state;
    this.tool = snapshot.tool;
    this.push({ t: serverTime, x: snapshot.x, y: snapshot.y, z: snapshot.z, rotY: snapshot.rotY }, snapshot.state);
    this.group.position.set(snapshot.x, snapshot.y, snapshot.z);
    this.group.rotation.y = snapshot.rotY;
  }

  push(sample: PoseSample, state: PlayerAnimState, tool = this.tool): void {
    this.buffer.push(sample);
    this.state = state;
    this.tool = tool;
  }

  update(serverNow: number, dt: number, seated: boolean): void {
    const pose = this.buffer.sample(serverNow);
    if (pose) {
      const moved = Math.hypot(pose.x - this.group.position.x, pose.z - this.group.position.z);
      // a first sample / teleport (join, vehicle exit) is no stride
      if (dt > 0 && moved <= TELEPORT_M) this.speed += (Math.min(20, moved / dt) - this.speed) * Math.min(1, dt * 8);
      this.group.position.set(pose.x, pose.y, pose.z);
      this.group.rotation.y = pose.rotY;
    }
    const next = animPair(this.state, this.speed, seated);
    if (this.rig.pair !== next) this.rig.play(next);
    this.rig.update(dt);
  }

  dispose(): void {
    this.rig.dispose();
    this.group.removeFromParent();
    this.#tag.material.map?.dispose();
    this.#tag.material.dispose();
  }
}

const NO_IDS: ReadonlySet<number> = new Set();
/** A pose jump this long between frames is not walking. */
const TELEPORT_M = 3;

export class RemotePlayers {
  readonly root = new THREE.Group();
  readonly #figures = new Map<number, RemoteFigure>();
  readonly props = new RemoteToolProps();
  #time = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'remote-players';
    this.root.add(this.props.root);
    scene.add(this.root);
  }

  /** Replaces everyone (init_state rebuild). */
  reset(players: readonly PlayerSnapshot[], serverTime: number): void {
    this.clear();
    for (const p of players) this.add(p, serverTime);
  }

  add(player: PlayerSnapshot, serverTime: number): void {
    this.remove(player.id);
    const figure = new RemoteFigure(player, serverTime);
    this.#figures.set(player.id, figure);
    this.root.add(figure.group);
  }

  remove(id: number): void {
    const figure = this.#figures.get(id);
    if (!figure) return;
    figure.dispose();
    this.#figures.delete(id);
  }

  /** Feeds one tick sample; unknown ids are ignored until player_joined / init_state. */
  push(id: number, sample: PoseSample, state: PlayerAnimState, tool?: number): void {
    this.#figures.get(id)?.push(sample, state, tool);
  }

  /** `seated`: short ids in a vehicle seat (a passenger sits too, F sends it as IDLE). */
  update(serverNow: number, dt: number, seated: ReadonlySet<number> = NO_IDS): void {
    this.#time += dt;
    const holders: PropHolder[] = [];
    for (const figure of this.#figures.values()) {
      figure.update(serverNow, dt, seated.has(figure.snapshot.id));
      const g = figure.group;
      holders.push({ x: g.position.x, y: g.position.y, z: g.position.z, rotY: g.rotation.y, tool: figure.tool, state: figure.state });
    }
    this.props.update(holders, this.#time);
  }

  get count(): number {
    return this.#figures.size;
  }

  /** The join snapshots (name, account) of everyone shown. */
  snapshots(): PlayerSnapshot[] {
    return [...this.#figures.values()].map((f) => f.snapshot);
  }

  /** Current interpolated poses for the radar. */
  pins(): RadarPin[] {
    return [...this.#figures.values()].map((f) => ({
      id: f.snapshot.id,
      x: f.group.position.x,
      z: f.group.position.z,
      rotY: f.group.rotation.y,
      color: f.snapshot.avatarColor
    }));
  }

  clear(): void {
    for (const figure of this.#figures.values()) figure.dispose();
    this.#figures.clear();
  }

  dispose(): void {
    this.clear();
    this.props.dispose();
    this.root.removeFromParent();
  }
}
