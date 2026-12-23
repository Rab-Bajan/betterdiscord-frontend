// A játék motorja: jelenet, renderelés, irányítás, előrejelzés és a hálózati állapot összefésülése.
import * as THREE from 'three';
import { SweepersRenderer } from './SweepersRenderer';
import { FirstPersonControls } from './FirstPersonControls';
import { InputManager, type InputListener } from '../input/InputManager';
import { stepBody, type BodyState, type MoveMode } from '../movement/MovementModel';
import { PredictionBuffer, SendRateLimiter } from '../net/Prediction';
import { ServerClock } from '../net/interpolation';
import { SceneEnvironment, nextWeatherBlend } from '../world/SceneEnvironment';
import { WorldBuilder } from '../world/WorldBuilder';
import { RemotePlayers } from '../world/RemotePlayers';
import { SweepersAudio } from '../audio/SweepersAudio';
import { AssetCache } from './AssetCache';
import { beginQualitySession, sessionQuality } from './quality';
import { WeatherFx } from '../world/WeatherFx';
import { WORLD_UNIFORMS, resetWorldUniforms } from '../world/materials';
import { clockLabel, extrapolateClock, lightingAt } from '../world/dayNight';
import { crossesClean } from '../world/lampState';
import { POSTFX_DRAW_CALLS, drawBudget } from '../world/drawPlan';
import { FIGURE_DRAW_CALLS, FIGURE_SHADOW_CASTERS, type RadarPin } from '../world/RemotePlayers';
import type { WeatherBlend } from '../world/SceneEnvironment';
import type { PlayerActionPayload, PlayerInputPayload, SweepHitPayload } from '../net/SweepersNet';
import { ackFor, type HexSnapshot, type InitState, type PlayerAnimState, type PlayerSnapshot, type TickSync } from '../../types';
import { DebrisWorld } from '../debris/DebrisWorld';
import { DEBRIS_DRAW_CALLS } from '../debris/DebrisRenderer';
import { PARTICLE_DRAW_CALLS } from '../debris/DebrisParticles';
import { CityLife } from '../world/ambient/CityLife';
import { detectorInterval, forwardOf, nearestBuriedCopper, predictUse, type UsePrediction } from '../debris/regions';
import { ITEM_NAMES, isJackpot } from '../debris/tables';
import type { CellPaint } from '../debris/ChunkStore';
import { ToolRig, RIG_DRAW_CALLS } from '../tools/ToolRig';
import { REMOTE_PROP_DRAW_CALLS } from '../tools/RemoteToolProps';
import { ToolSession } from '../tools/ToolSession';
import { BAG_SLOT, chooseSlot } from '../tools/hotbar';
import { HAND_TOOL, KIOSK_RADIUS_M, KOFOLA_SPRINT, WORKBENCH_RADIUS_M, isBroom, toolSpec } from '../tools/catalog';
import { hotbarSlot, type InputAction } from '../input/keymap';
import {
  DEFAULT_PERSONAL,
  RATE_LIMITED_CODE,
  isToastable,
  type ActionAck,
  type ChunkUpdate,
  type PersonalState,
  type Refusal,
  type SweepAck
} from '../../debrisTypes';
import { SWEEPERS_ERRORS } from '../../errors';
import { LogisticsStore } from '../logistics/LogisticsStore';
import { LOGISTICS_DRAW_CALLS, LogisticsRenderer, type CarriedBag } from '../logistics/LogisticsRenderer';
import { BAG_TIERS, CRANE, STRUCT_TYPES, T_DOCK, isBeltLike } from '../logistics/tables';
import { inPorts, landmarkOutPort, pathPoint } from '../logistics/network';
import { checkPlacement, footprint, freeOutPorts, ghostAt, refusalText, structureColliders, type PlaceCheck } from '../logistics/placement';
import { craneBags, nearestJam, nearestPickableBag, structName, throwWorld } from '../logistics/queries';
import { THROW_TAP_MS, chargePower, simulateThrow } from '../logistics/throwArc';
import { TieAnimation, chooseInteraction } from '../logistics/interact';
import { nextBagTier, shownBagTier } from '../tools/hotbar';
import type { LogisticsActionPayload, PlaceStructurePayload } from '../net/SweepersNet';
import { parseCraneAck, parseOkAck, parseThrowAck, type LogisticsInit, type LogisticsUpdate, type OkAck, type PlaceAck, type StructRow, type TieAck } from '../../logisticsTypes';
import { DEFAULT_CLOCK, type ClockState, type DistrictUnlocked, type WeatherKind, type WeatherState } from '../../worldTypes';
import { ECONOMY_DRAW_CALLS, EconomyRenderer } from '../economy/EconomyRenderer';
import { LED_SHOW_MS } from '../economy/tables';
import { SCALE_PROMPT, SMOKE_TOAST, coinToast, copperChip, gridToast, gridVisual, inspectionToast, inspectorChip, receiptLines, tickerText, weighedToast } from '../economy/format';
import { ScaleWatch, inZone, nearestGreasePoint, scaleAt, scaleZones, type ScaleZone } from '../economy/world';
import { parseGeneratorAck, parseGreaseAck, type EconomyInit, type EconomyUpdate, type GridRow, type Inspection, type LmeRow, type ScaleWeighed } from '../../economyTypes';
import { EYE_HEIGHT } from './FirstPersonControls';
import { VehicleStore } from '../vehicles/VehicleStore';
import { VEHICLE_DRAW_CALLS, VehicleRenderer, type VehiclePose } from '../vehicles/VehicleRenderer';
import { newVehicleBody, stepVehicle, vehicleTop, type VehicleBody, type VehicleWorld } from '../vehicles/VehicleModel';
import { HORN_RANGE_M, JERRYCAN, GARAGE, VEHICLE, VEHICLE_TYPES, endCircles, vehicleToWorld, type VehicleType } from '../vehicles/tables';
import { CURB_TOAST, PUNCTURE_TOAST, REPAIR_PROMPT, ignitionPrompt, STALL_TOAST, dashValues, fuelToast, hornToast, nearestBed, nearestEnterable, nearestFiller, nearestRepairable, tipToast, type DashValues } from '../vehicles/dash';
import { parseBedAck, parseExitAck, parseRefuelAck, parseRepairAck, parseTipAck, type EnterAck, type Vehicle, type VehicleUpdate } from '../../vehicleTypes';
import type { VehicleActionPayload, VehicleDrivePayload } from '../net/SweepersNet';
import { ledKgDg } from '../economy/format';
import type { EngineKind, SfxId } from '../audio/SweepersAudio';
import { RobotStore } from '../robots/RobotStore';
import { ROBOT_DRAW_CALLS, RobotRenderer, type RobotPose } from '../robots/RobotRenderer';
import { VoiceQueue, browserSpeak, speakerVoice, type Speak } from '../audio/VoiceQueue';
import { BELA_RANGE_M, BELA_SPEAKER, BelaBa, PEDESTRIAN_SPEAKER, Pedestrians, RADIO_SPEAKER, SHOUT_LINES, belaWeighedLine, shoutAudible, wheelSector } from '../audio/voiceLines';
import { AmbientDirector, bedFor } from '../audio/ambient';
import { BAG_STEP_M, onRoad, stepSurface } from '../audio/footsteps';
import { RADIO_OFF_TOAST, RADIO_ON_TOAST, RadioProgram, radioVehicle } from '../audio/radio';
import { MAX_VOICES, type RemoteEngine } from '../audio/SweepersAudio';
import { hexToWorld } from '../world/hexGrid';
import { CELL_M, cellKg } from '../debris/tables';
import type { VoiceShout } from '../../types';
import { NO_HOPPER_TOAST, ROBOT_TYPES, TETHER_TOAST, freedToast, isActiveState } from '../robots/tables';
import { nearestFreeable, robotName, tabletRows, type TabletRow } from '../robots/fleet';
import { DISTRICT_NAMES } from '../../types';
import type { FleetStatsAck, Robot, RobotAck, RobotUpdate } from '../../robotTypes';
import type { RobotCommandPayload } from '../net/SweepersNet';
import { DEFAULT_SECURITY, TOGGLE_LABELS, buildLocked, driverLocked, isHost, robotsLocked, type DistrictCleared, type RoomSecurity, type RoomSecurityAck, type RoomSecurityPayload } from '../../coopTypes';
import { FIREWORK_DRAW_CALLS, Fireworks, launchSites } from '../world/Fireworks';
import type { PlayerSnapshot as RosterPlayer } from '../../types';

export interface SweepersHud {
  readonly district: number | null;
  /** One decimal (spec 30 banner: "68.4% TISZTA"). */
  readonly cleanliness: number | null;
  readonly teamFunds: number;
  readonly cash: number;
  /** In-game wall clock "HH:MM". */
  readonly clock: string;
  readonly day: number;
  readonly night: boolean;
  readonly weather: WeatherKind;
  readonly districtLocked: boolean;
  /** Phase E; null on a server without the economy. */
  readonly economy: SweepersEconomyHud | null;
}

/** Phase E HUD state (E.7). */
export interface SweepersEconomyHud {
  /** Blueprint mask (bit i = machine 14 + i). */
  readonly bp: number;
  readonly grid: GridRow;
  readonly lme: LmeRow;
  /** `Réz +15 %`. */
  readonly copper: string;
  /** Countdown chip with the worst district. */
  readonly inspector: string;
  /** Scale ring progress 0..1 (null: not on a scale with goods). */
  readonly scale: number | null;
  /** `Állj meg 2 mp-re a mérlegen` / `Zsírzás (E)`. */
  readonly prompt: string | null;
  readonly unlocked: readonly number[];
}

export interface SweepersDebugStats {
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
  /** Planned worst-case draw calls of the loaded city (all passes) vs. the 400 limit. */
  readonly plannedDrawCalls: number | null;
  readonly lod: { readonly near: number; readonly mid: number; readonly far: number; readonly culled: number } | null;
  readonly debris: number;
  readonly conveyors: number;
  /** Vehicles in the room (Phase F). */
  readonly vehicles: number;
  /** Robots in the room (Phase G). */
  readonly robots: number;
  /** Grid state 0 ok / 1 brownout / 2 blackout and demand kW (Phase E), null without the economy. */
  readonly grid: { readonly st: number; readonly kW: number } | null;
  readonly rttMs: number | null;
  /** Live one-shots / the cap (H.6). */
  readonly audio: { readonly live: number; readonly cap: number };
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Tools, stamina and pack for the hotbar / gauges (spec 59/60), ~10 Hz when something changed. */
export interface SweepersPlayerHud {
  readonly personal: PersonalState;
  /** Equipped tool as shown (a pending switch shows at once). */
  readonly tool: number;
  /** 0..100, one decimal. */
  readonly stamina: number;
  readonly fx: { readonly stench: boolean; readonly beer: boolean; readonly kofola: boolean };
  /** E opens the MÉH műhely (workbench) / the Büfé here. */
  readonly shop: { readonly workbench: boolean; readonly kiosk: boolean };
  /** The server streams debris (Phase C). */
  readonly debris: boolean;
  /** Phase D: a bag in hand, the tier slot 6 shows (null: no stock), the tie progress 0..1. */
  readonly carrying: boolean;
  readonly bagTier: number | null;
  readonly tie: number;
  /** Phase I (142): the SPRINT chip. */
  readonly sprinting: boolean;
}

/** Build mode (65): the selected type, rotation, level and why the ghost is red (null: green). */
export interface SweepersBuildHud {
  readonly type: number;
  readonly rot: number;
  readonly lvl: number;
  readonly reason: string | null;
}

/** Phase F (F.7): the dash while seated, the on-foot prompt and the room's vehicle types (shop). */
export interface SweepersVehicleHud {
  readonly dash: DashValues | null;
  readonly prompt: string | null;
  readonly owned: readonly number[];
}

/** What E opened (D.7): the crane panel, the office (MÉH műhely + Logisztika) or the büfé; Tab the PDA, M the map (I.7). */
export type SweepersPanel = 'crane' | 'office' | 'kiosk' | 'pda' | 'map';

/** Phase I (I.7): the room's permissions as the viewer sees them. */
export interface SweepersSecurityHud {
  readonly security: RoomSecurity;
  readonly host: boolean;
  readonly selfId: number | null;
  readonly buildLocked: boolean;
  readonly robotsLocked: boolean;
}

/** One Géppark row (145). */
export interface PdaVehicleRow {
  readonly id: number;
  readonly type: number;
  readonly name: string;
  readonly fuel: string;
  readonly state: string;
  readonly driver: string | null;
  readonly owner: string | null;
  readonly locked: boolean;
}

/** The M map's live layers (144), polled at 4 Hz. */
export interface SweepersMapData {
  readonly vehicles: readonly { readonly x: number; readonly z: number; readonly type: number }[];
  readonly robots: readonly { readonly x: number; readonly z: number; readonly type: number }[];
  readonly belts: readonly { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number }[];
  readonly powered: boolean;
}

/** Phase G (G.7): the tablet rows, the robots for its map, the room's upgrade bits and shop counts. */
export interface SweepersFleetHud {
  readonly rows: readonly TabletRow[];
  readonly robots: readonly Robot[];
  readonly upg: number;
  /** Robots per type, docks without a robot. */
  readonly counts: readonly number[];
  readonly freeDocks: number;
  /** Phase I: the Géppark vehicle rows. */
  readonly vehicles: readonly PdaVehicleRow[];
}

/** Main-pass draws Phase C adds on top of the city plan and the figures (≤ 16, C.7). */
export const PHASE_C_DRAW_CALLS = DEBRIS_DRAW_CALLS + RIG_DRAW_CALLS + REMOTE_PROP_DRAW_CALLS + PARTICLE_DRAW_CALLS;
/** Main-pass draws Phase D adds, plus E's machines (4) and processed bag tiers (2) that ride its renderer. */
export const PHASE_D_DRAW_CALLS = LOGISTICS_DRAW_CALLS;
/** Main-pass draws of the Phase E economy renderer (LED, ticker, car, smoke, grease markers). */
export const PHASE_E_DRAW_CALLS = ECONOMY_DRAW_CALLS;
/** Main-pass draws of the Phase F vehicles (bodies 6, beds, wheels, glows); the garage rides the logistics families. */
export const PHASE_F_DRAW_CALLS = VEHICLE_DRAW_CALLS;
/** Main-pass draws of the Phase G robots (bodies 3, parts 1); the dock rides the logistics families. */
export const PHASE_G_DRAW_CALLS = ROBOT_DRAW_CALLS;
/** Phase I: the fireworks layer (only while a show runs; budgeted as the worst case). */
export const PHASE_I_DRAW_CALLS = FIREWORK_DRAW_CALLS;

/** Radar snapshot (spec 30), ~10 Hz. */
export interface SweepersRadar {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly selfColor: string;
  readonly players: readonly RadarPin[];
  readonly hexes: readonly HexSnapshot[];
  readonly unlocked: ReadonlySet<number>;
  readonly weighbridge: { readonly x: number; readonly z: number } | null;
}

export interface SweepersGameCallbacks {
  onReady(): void;
  onHud(hud: SweepersHud): void;
  onDebug(stats: SweepersDebugStats): void;
  onRadar(radar: SweepersRadar): void;
  onLockChange(locked: boolean): void;
  onAction: InputListener;
  /** False while the network cannot take inputs (disconnected / rejoining): nothing is recorded. */
  canSend(): boolean;
  sendInput(input: PlayerInputPayload): void;
  /** Phase C: false when nothing was sent. */
  sendSweep(hit: SweepHitPayload, onAck: (ack: SweepAck) => void): boolean;
  sendAction(action: PlayerActionPayload, onAck: (ack: ActionAck) => void): boolean;
  onPlayer(hud: SweepersPlayerHud): void;
  /** A short Hungarian message for the player. */
  onToast(text: string): void;
  /** Phase D sends (false: nothing was sent). */
  tieBag(tier: number, onAck: (ack: TieAck) => void): boolean;
  placeStructure(req: PlaceStructurePayload, onAck: (ack: PlaceAck) => void): boolean;
  deleteStructure(id: number, onAck: (ack: OkAck) => void): boolean;
  logisticsAction<T>(action: LogisticsActionPayload, parse: (value: unknown) => T, onAck: (ack: T) => void): boolean;
  /** E opened a panel (D.7 priority 3–5). */
  onPanel(panel: SweepersPanel): void;
  /** Build mode state, null when it is off. */
  onBuild(hud: SweepersBuildHud | null): void;
  /** Phase E: the weigher's receipt strip (88), one string per printed line. */
  onReceipt(lines: readonly string[]): void;
  /** Phase F sends (false: nothing was sent) and the vehicle HUD. */
  sendDrive(drive: VehicleDrivePayload): void;
  vehicleEnter(id: number, seat: number, onAck: (ack: EnterAck) => void): boolean;
  vehicleAction<T>(action: VehicleActionPayload, parse: (value: unknown) => T, onAck: (ack: T) => void): boolean;
  onVehicle(hud: SweepersVehicleHud): void;
  /** Phase G sends (false: nothing was sent), the fleet HUD and the robot voice subtitle (4 s). */
  robotCommand(cmd: RobotCommandPayload, onAck: (ack: RobotAck) => void): boolean;
  robotFree(id: number, onAck: (ack: RobotAck) => void): boolean;
  fleetStats(onAck: (ack: FleetStatsAck) => void): boolean;
  onFleet(hud: SweepersFleetHud): void;
  /** The full line (`{speaker}: {text}`, robots bare) and its speaker (null: none). */
  onSubtitle(text: string, speaker?: string | null): void;
  /** Phase H: the shout (false: nothing was sent) and the V wheel (null: closed, else the selected sector or null). */
  sendShout(line: number, onAck: (ack: OkAck) => void): boolean;
  onWheel(state: { readonly sector: number | null } | null): void;
  /** Phase I: host toggles (false: nothing sent), the permissions HUD, the celebration banner and the ticker float. */
  roomSecurity(req: RoomSecurityPayload, onAck: (ack: RoomSecurityAck) => void): boolean;
  onSecurity(hud: SweepersSecurityHud): void;
  onCelebration(event: { readonly district: number; readonly bonus: number }): void;
  onFloat(target: 'team' | 'cash', delta: number): void;
}

const KEEPALIVE_MS = 1000;
const DEBUG_INTERVAL_MS = 250;
const RADAR_INTERVAL_MS = 100;
/** Weather cross-fade, seconds; the road soaks in over WET_IN_S and dries over WET_OUT_S. */
const WEATHER_FADE_S = 4;
const WET_IN_S = 20;
const WET_OUT_S = 45;
const STEP_LENGTH = { WALK: 1.9, SPRINT: 2.5 } as const;
const PLAYER_HUD_INTERVAL_MS = 100;
/** After a use the sent state shows the tool animation this long. */
const USE_STATE_MS = 600;
/** Kick contact (C.3): within 0.45 m of a loose can at > 1 m/s; one kick per can per second. */
const KICK_RADIUS_M = 0.45;
const KICK_MIN_SPEED = 1;
const KICK_COOLDOWN_MS = 1000;
/** Kicks share the server's player_action bucket (5/s) with select and dump: ≤ 1 per frame, ≤ 2 per second. */
const KICKS_PER_S = 2;
/** A rate-limited `select` is sent once more after this delay, without a toast. */
const SELECT_RETRY_MS = 250;
const ACID_TOAST_MS = 3000;
/** Beer wobble (59): camera roll of 1.5° at 0.6 Hz. */
const BEER_ROLL_RAD = (1.5 * Math.PI) / 180;
const BEER_HZ = 0.6;
const EXHAUSTED_TOAST_MS = 2500;
/** Build camera (65): 45° pitch, 18 m behind and above the player. */
const BUILD_CAM_M = 18;
const BUILD_PITCH = -Math.PI / 4;
/** Jam buzzer: every 2 s within 25 m (D.7). */
const BUZZER_MS = 2000;
const BUZZER_RANGE_M = 25;
const KG_FORMAT = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 });
const formatKg = (kg: number): string => KG_FORMAT.format(kg);
const JAM_TOAST = 'Elakadt a szalag! Üsd meg a vészgombot seprűvel (E).';
/** The smoke toast only for machines this close (as the jam buzzer). */
const SMOKE_RANGE_M = 25;
/** Cockpit (98): the camera lerps into the seat eye this long; a seated eye is this far above the seat. */
const SEAT_LERP_MS = 400;
const SEATED_EYE_M = 0.75;
const VEHICLE_HUD_INTERVAL_MS = 100;
const SMOKE_EVERY_MS = 150;
const BRUSH_EVERY_MS = 1100;
/** The garage toast once no litre arrived for this long. */
const GARAGE_TOAST_MS = 1500;
/** Robot audio (G.7): the jam chime every 4 s within 30 m, the motor of the nearest active robot within 20 m. */
const DISTRESS_MS = 4000;
const DISTRESS_RANGE_M = 30;
const MOTOR_RANGE_M = 20;
const MOTOR_EVERY_MS = 900;
/** Robot toasts (noHopper) only this close. */
const ROBOT_TOAST_RANGE_M = 60;
const FLEET_HUD_INTERVAL_MS = 250;
/** The engine loop of a vehicle type (H.3: the Multicar runs the Lada's). */
const engineOf = (type: number): EngineKind | null => (type === 2 ? 'simson' : type === 3 || type === 4 ? 'lada' : type >= 5 ? 'ifa' : null);
/** Vehicle sounds (H.2 DEFAULTs): Lada backfire, IFA air brake and reverse beeper. */
const BACKFIRE_CHANCE = 0.25;
const BACKFIRE_GAP_MS = 8000;
const AIR_BRAKE_FROM = 2;
const AIR_BRAKE_TO = 0.3;
const BEEPER_MS = 1000;
const REVERSE_MIN = 0.3;
const IFA_TYPE = 5;
const LADA_TYPE = 3;
/** A footstep on a deck this far above the terrain clanks (a bed, a walkway). */
const RAISED_DECK_M = 0.2;
/** Phase I texts (I.8). */
const HUNGRY_TOAST = 'Éhes vagy – egyél valamit a büfében.';
const THIRSTY_TOAST = 'Szomjas vagy – igyál valamit.';

/** Géppark rows (145): name, fuel, wheel state, driver, owner and the lock icon. */
export function pdaVehicleRows(rows: readonly Vehicle[], names: ReadonlyMap<number, string>, security: RoomSecurity): PdaVehicleRow[] {
  return rows.map((r) => {
    const t = VEHICLE_TYPES[r.type];
    const tank = t?.tankL ?? 0;
    const driver = r.seats[0] ?? 0;
    return {
      id: r.id,
      type: r.type,
      name: t?.name ?? `#${r.id}`,
      fuel: t?.fuel === null || tank === 0 ? 'kézi' : `${Math.round(r.fuelL)} / ${tank} L`,
      state: r.punct ? 'Defekt' : r.align > 0 ? `Futómű elállítva (${r.align}/4)` : 'Rendben',
      driver: driver === 0 ? null : names.get(driver) ?? 'Játékos',
      owner: security.owners.get(r.id) ?? null,
      locked: security.ignitionLock
    };
  });
}

const START_SFX: readonly (SfxId | null)[] = [null, null, 'sfx_simson_2t', 'sfx_lada_engine', 'sfx_ifa_diesel', 'sfx_ifa_diesel'];

export const EMPTY_HUD: SweepersHud = {
  district: null,
  cleanliness: null,
  teamFunds: 0,
  cash: 0,
  clock: '06:00',
  day: 1,
  night: false,
  weather: 'clear',
  districtLocked: false,
  economy: null
};

export class SweepersGame {
  /** First field: every renderer and material below is built at this game's quality. */
  readonly quality = beginQualitySession();
  readonly input = new InputManager();
  readonly audio = new SweepersAudio();
  readonly #renderer: SweepersRenderer;
  readonly #scene = new THREE.Scene();
  readonly #controls: FirstPersonControls;
  readonly #env: SceneEnvironment;
  readonly #world: WorldBuilder;
  readonly #remotes: RemotePlayers;
  readonly #rain: WeatherFx;
  readonly #debris: DebrisWorld;
  readonly #rig = new ToolRig();
  readonly #tools = new ToolSession(DEFAULT_PERSONAL, 0);
  readonly #prediction = new PredictionBuffer();
  readonly #limiter = new SendRateLimiter(50);
  readonly #clock = new ServerClock();
  readonly #frameClock = new THREE.Clock();
  readonly #cb: SweepersGameCallbacks;
  readonly #resizeObserver: ResizeObserver | null;
  readonly #onWindowResize: () => void;
  readonly #onCanvasClick: () => void;
  readonly #offAction: () => void;
  readonly #offToolAction: () => void;

  readonly #body: BodyState = { x: 0, y: 0, z: 0, vy: 0, grounded: true };
  #mode: MoveMode = 'IDLE';
  #selfId: number | null = null;
  #ready = false;
  #lastSent = { x: NaN, y: NaN, z: NaN, rotY: NaN, state: '', at: -Infinity };
  #stepDistance = 0;
  #rttMs: number | null = null;
  #hud: SweepersHud = EMPTY_HUD;
  #frames = 0;
  #fps = 0;
  #lastDebug = 0;
  #lastRadar = 0;
  #clockState: ClockState = DEFAULT_CLOCK;
  #weather: WeatherState = { kind: 'clear', untilServerTime: null };
  #weatherBlend: WeatherBlend = { from: 'clear', to: 'clear', t: 1 };
  #wetness = 0;
  #selfColor = '#FF7A1A';
  #elapsed = 0;
  #debrisOn = false;
  #lastUseAt = -Infinity;
  #lastPlayerHud = 0;
  #playerHud: SweepersPlayerHud | null = null;
  #kicked = new Map<number, number>();
  #kickTimes: number[] = [];
  #selectRetry: ReturnType<typeof setTimeout> | null = null;
  #inAcid = false;
  #lastAcidToast = -Infinity;
  #lastExhaustedToast = -Infinity;
  #lastDetectorClick = -Infinity;
  #stenchUntil = 0;
  readonly #logistics = new LogisticsStore();
  readonly #logi = new LogisticsRenderer(this.#logistics);
  #logisticsOn = false;
  #structVersion = -1;
  /** Bag in this player's hands (tick row `carry`), 0 = none. */
  #carry = 0;
  /** Remote player id → carried bag id. */
  readonly #carriers = new Map<number, number>();
  #bagTier: number | null = null;
  readonly #tie = new TieAnimation();
  /** Build mode (65): type, rotation, level; null when off. */
  #build: { type: number; rot: number; lvl: number } | null = null;
  #buildHud: SweepersBuildHud | null = null;
  #ghost: (PlaceStructurePayload & { check: PlaceCheck }) | null = null;
  #hover: { x: number; z: number } | null = null;
  #lastBuzzer = -Infinity;
  readonly #econ = new EconomyRenderer();
  /** Phase E mirror (init_state.economy + `miskolc:economy`); null without the economy. */
  #economy: { funds: number; bp: number; grid: GridRow; lme: LmeRow; insp: EconomyInit['insp'] } | null = null;
  #scales: readonly ScaleZone[] = [];
  readonly #scaleWatch = new ScaleWatch();
  #scaleRing: number | null = null;
  #greaseNear = false;
  /** Machines seen smoking (the toast fires once per start). */
  #smoking = new Set<number>();
  readonly #vehicles = new VehicleStore();
  readonly #vehRender = new VehicleRenderer();
  /** Own seat (vehicle id, seat); the driver (seat 0) predicts `#drive`. */
  #seat: { readonly id: number; readonly seat: number } | null = null;
  #drive: VehicleBody | null = null;
  /** Pose of the last corr snap (review M3). */
  #lastSnap: { readonly x: number; readonly z: number; readonly rotY: number } | null = null;
  #driveSeq = 0;
  readonly #driveLimiter = new SendRateLimiter(50);
  #lastDrive = { x: NaN, z: NaN, rotY: NaN, at: -Infinity };
  /** Where the camera starts its 400 ms lerp into the seat. */
  #camFrom: { readonly x: number; readonly y: number; readonly z: number; readonly at: number } | null = null;
  readonly #seatFeet = { x: 0, y: 0, z: 0 };
  readonly #tipStart = new Map<number, number>();
  /** Remote vehicles' rolled metres (wheel spin), from their interpolated poses. */
  readonly #odo = new Map<number, { x: number; z: number; odo: number }>();
  #engineSince = 0;
  #lastSmoke = -Infinity;
  #lastBrush = -Infinity;
  #garageL = 0;
  #garageAt = 0;
  #vehicleHudKey = '';
  #lastVehicleHud = 0;
  readonly #robots = new RobotStore();
  readonly #robotRender = new RobotRenderer();
  readonly #voice: VoiceQueue;
  readonly #bela = new BelaBa();
  readonly #pedestrians = new Pedestrians();
  readonly #ambient = new AmbientDirector();
  /** Short id → username (shout subtitles). */
  readonly #names = new Map<number, string>();
  #onScale: number | null = null;
  /** The V wheel: mouse travel since it opened; null when closed. */
  #wheel: { dx: number; dy: number; sector: number | null } | null = null;
  #radio: RadioProgram | null = null;
  #throttle = 0;
  #prevThrottle = 0;
  #lastBackfire = -Infinity;
  /** Per vehicle: the air brake is armed above 2 m/s, the last reverse beep, the last pose (remote reverse). */
  readonly #vehAudio = new Map<number, { armed: boolean; beep: number; x: number; z: number }>();
  readonly #fwd = new THREE.Vector3();
  readonly #up = new THREE.Vector3();
  #lastDistress = -Infinity;
  #lastMotor = -Infinity;
  #fleetKey = '';
  #lastFleet = 0;
  #security: RoomSecurity = DEFAULT_SECURITY;
  #cleared = 0;
  readonly #fireworks = new Fireworks();
  /** Traffic, walkers, street furniture, weather particles, cleaning FX (medium+; nothing on low). */
  readonly #life = new CityLife();
  /** Remote short ids in a vehicle seat, refilled every frame. */
  readonly #seated = new Set<number>();
  readonly #euler = new THREE.Euler(0, 0, 0, 'YXZ');
  readonly #ray = new THREE.Raycaster();
  readonly #rayNdc = new THREE.Vector2();
  constructor(mount: HTMLElement, callbacks: SweepersGameCallbacks, speak: Speak | null = browserSpeak()) {
    this.#cb = callbacks;
    this.#voice = new VoiceQueue((text, speaker) => callbacks.onSubtitle(text, speaker), speak, {
      volume: () => this.audio.voiceVolume,
      onSpeaking: (on) => (on ? this.audio.beginDuck() : this.audio.endDuck())
    });
    this.audio.ground = (x, z) => this.#world.groundAt(x, z);
    this.#renderer = new SweepersRenderer(mount);
    const canvas = this.#renderer.canvas;
    this.#onCanvasClick = () => {
      if (this.#build === null) this.lock();
    };
    this.#onWindowResize = () => this.#renderer.resize(this.#controls.camera);
    let controls: FirstPersonControls | null = null;
    let observer: ResizeObserver | null = null;
    try {
      controls = new FirstPersonControls(canvas, (locked) => {
        // build mode releases the pointer on purpose (the cursor aims the ghost) and keeps playing
        this.input.gameplayEnabled = locked || this.#build !== null;
        if (!locked && this.#build === null) {
          this.input.clear();
          this.#tie.cancel(); // a tie never completes behind the pause menu
        }
        callbacks.onLockChange(locked);
      });
      this.#controls = controls;
      this.#env = new SceneEnvironment(this.#scene);
      this.#world = new WorldBuilder(this.#scene);
      this.#remotes = new RemotePlayers(this.#scene);
      this.#rain = new WeatherFx();
      this.#debris = new DebrisWorld((x, z) => this.#world.groundAt(x, z));
      controls.camera.add(this.#rig.root);
      this.#scene.add(controls.camera, this.#rain.root, this.#debris.root, this.#logi.root, this.#econ.root, this.#vehRender.root, this.#robotRender.root, this.#fireworks.root, this.#life.root);
      resetWorldUniforms();

      this.input.attach(window, canvas);
      this.#offAction = this.input.onAction(callbacks.onAction);
      this.#offToolAction = this.input.onAction((action, edge, heldMs) => {
        if (action === 'voiceWheel') this.#voiceWheel(edge === 'down', heldMs !== undefined);
        else if (edge === 'down') this.#toolAction(action);
        else if (action === 'primaryUse' && heldMs !== undefined) this.#primaryUp(heldMs); // a cancelled release (Esc, blur) never throws
      });
      canvas.addEventListener('click', this.#onCanvasClick);

      window.addEventListener('resize', this.#onWindowResize);
      observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(this.#onWindowResize) : null;
      this.#resizeObserver = observer;
      observer?.observe(mount);
      this.#renderer.resize(controls.camera);

      this.#renderer.renderer.setAnimationLoop(() => this.#frame());
    } catch (err) {
      // a half-built game must not leak the WebGL context or global listeners
      window.removeEventListener('resize', this.#onWindowResize);
      observer?.disconnect();
      canvas.removeEventListener('click', this.#onCanvasClick);
      controls?.dispose();
      this.input.dispose();
      this.#scene.clear();
      AssetCache.get().releaseGpu();
      this.#renderer.dispose();
      throw err;
    }
  }

  /** Where the server's path check of the next input starts (null: not checked); F3 / tests. */
  get pathOrigin(): { readonly x: number; readonly z: number } | null {
    return this.#world.collision.pathOrigin;
  }

  /** Pointer lock + audio unlock; must run inside a user gesture. */
  lock(): void {
    if (!this.#ready) return;
    this.audio.unlock();
    this.#controls.lock();
  }

  unlock(): void {
    this.#controls.unlock();
  }

  /** Full (re)build from init_state: first join and every reconnect (spec 13). */
  applyInit(state: InitState): void {
    const now = performance.now();
    this.#selfId = state.selfId;
    this.#clock.observe(state.serverTime, now);
    this.#debrisOn = state.debris !== null;
    this.#cancelSelectRetry();
    this.#debris.reset(); // the server streams the interest disc again; the mask keeps what it shows
    this.#world.load(state.layout, state.hexes, state.unlockedDistricts);
    this.#life.load(state.layout, (x, z) => this.#world.groundAt(x, z));
    this.#tools.reset(state.personal, now);
    this.#applyLogisticsInit(state.logistics, state.serverTime);
    this.#applyEconomyInit(state.economy);
    this.#carry = state.players.find((p) => p.id === state.selfId)?.carry ?? 0;
    this.#carriers.clear();
    for (const p of state.players) if (p.id !== state.selfId && p.carry !== 0) this.#carriers.set(p.id, p.carry);
    this.#tie.cancel();
    this.#setBuild(null);
    this.#rig.setTool(state.personal.toolTier);
    this.#stenchUntil = state.personal.fx.stench ?? 0;
    const self = state.players.find((p) => p.id === state.selfId);
    if (self) {
      const ground = this.#world.collision.support(self.x, self.z);
      Object.assign(this.#body, { x: self.x, y: Math.max(self.y, ground), z: self.z, vy: 0, vx: 0, vz: 0, grounded: self.y <= ground + 0.05 });
      this.#controls.setYaw(self.rotY);
      this.#selfColor = self.avatarColor;
    }
    this.#remotes.reset(state.players.filter((p) => p.id !== state.selfId), state.serverTime);
    this.#names.clear();
    for (const p of state.players) this.#names.set(p.id, p.username);
    this.#vehicles.applyInit(state.vehicles, state.serverTime);
    this.#robots.applyInit(state.robots, state.serverTime);
    this.#fleetKey = '';
    this.#cleared = state.cleared;
    this.#applySecurity(state.security, false);
    this.#tipStart.clear();
    this.#odo.clear();
    this.#seat = null;
    this.#drive = null;
    this.#syncSeat(now); // a seat kept through the reconnect grace (spec 13) boards again
    this.#prediction.reset(this.#body);
    this.#world.collision.setPathOrigin(this.#body.x, this.#body.z);
    this.#lastSent.at = -Infinity;
    this.#clockState = state.clock;
    this.#weather = state.weather;
    this.#weatherBlend = { from: state.weather.kind, to: state.weather.kind, t: 1 };
    this.#wetness = state.weather.kind === 'drizzle' ? 1 : 0;
    this.#hud = { ...this.#hud, teamFunds: state.economy?.funds ?? state.teamFunds, cash: state.personal.cash, district: null, cleanliness: null, weather: state.weather.kind, economy: null };
    this.#updateHud(true);
    this.#emitPlayerHud(now, true);
    if (!this.#ready) {
      this.#ready = true;
      this.#cb.onReady();
    }
  }

  applyTick(tick: TickSync): void {
    const now = performance.now();
    this.#clock.observe(tick.t, now);
    const self = this.#selfId;
    const ack = self === null ? null : ackFor(tick, self);
    if (ack !== null) this.#prediction.acknowledge(ack);
    for (const p of tick.players) {
      if (p.id === self) this.#carry = p.carry;
      else if (p.carry !== 0) this.#carriers.set(p.id, p.carry);
      else this.#carriers.delete(p.id);
      if (p.id === self) {
        if (!p.corr || this.#seat) continue; // own pose is predicted locally (the seat while seated); only corrections apply
        const fixed = this.#prediction.reconcile(p, ack, this.#body);
        Object.assign(this.#body, fixed);
        const origin = this.#prediction.lastSent;
        if (origin) this.#world.collision.setPathOrigin(origin.x, origin.z);
        const ground = this.#world.collision.support(fixed.x, fixed.z);
        this.#body.grounded = fixed.y <= ground + 0.05;
        if (this.#body.grounded) {
          this.#body.vy = 0;
          this.#body.y = Math.max(fixed.y, ground);
        }
        continue;
      }
      this.#remotes.push(p.id, { t: tick.t, x: p.x, y: p.y, z: p.z, rotY: p.rotY }, p.state, p.tool);
    }
    for (const id of tick.gone) {
      this.#remotes.remove(id);
      this.#carriers.delete(id);
    }
  }

  addPlayer(player: PlayerSnapshot): void {
    this.#names.set(player.id, player.username);
    if (player.id === this.#selfId) return;
    this.#remotes.add(player, this.#clock.now(performance.now()));
  }

  removePlayer(id: number): void {
    this.#remotes.remove(id);
    this.#carriers.delete(id);
  }

  /** `miskolc:structure_spawned`: shown at once; colliders and links follow. */
  applyStructureSpawned(row: StructRow): void {
    this.#logistics.applySpawned(row);
  }

  /** `miskolc:logistics_update` (D.5): the maps, arcs, bursts, crane and fills. */
  applyLogistics(update: LogisticsUpdate): void {
    const events = this.#logistics.applyUpdate(update);
    const { x, z } = this.#body;
    for (const b of events.bursts) {
      this.audio.sfx('sfx_bag_burst', b);
      this.#debris.particles.puff({ x: b.x, y: this.#world.groundAt(b.x, b.z) + 0.2, z: b.z }, 14);
    }
    if (events.jammed.some((r) => Math.hypot(r.x - x, r.z - z) <= BUZZER_RANGE_M)) this.#cb.onToast(JAM_TOAST);
    for (const r of events.packing.slice(0, 3)) this.audio.sfx(r.type === 15 ? 'sfx_baler_crunch' : r.type === 14 ? 'sfx_stripper_whirr' : 'sfx_packager_cycle', r);
    if (update.crane) this.audio.sfx('sfx_crane_motor', { x: update.crane.fx, z: update.crane.fz });
  }

  /** `miskolc:economy` (E.5): funds, blueprints, grid, LME, inspector and trommel coins. */
  applyEconomy(u: EconomyUpdate): void {
    const e = this.#economy;
    if (!e) return;
    if (u.funds !== undefined) {
      if (u.funds > e.funds) this.#cb.onFloat('team', u.funds - e.funds);
      e.funds = u.funds;
      this.#hud = { ...this.#hud, teamFunds: u.funds };
    }
    if (u.bp !== undefined) e.bp = u.bp;
    if (u.grid) {
      const toast = gridToast(e.grid, u.grid);
      if (toast) this.#cb.onToast(toast);
      if (u.grid.st === 2 && e.grid.st !== 2) this.audio.sfx('sfx_power_down');
      if (u.grid.st === 1 && e.grid.st !== 1) this.audio.sfx('sfx_generator_sputter', this.#world.layout?.landmarks.generator);
      e.grid = u.grid;
      this.#logistics.pf = u.grid.pf;
    }
    if (u.lme) {
      e.lme = u.lme;
      this.#econ.setTicker(tickerText(u.lme));
    }
    if (u.insp) e.insp = u.insp;
    for (const c of u.coins) {
      this.#cb.onToast(coinToast(c.ft));
      this.audio.sfx('sfx_coin_drop', this.#logistics.structures.get(c.node));
    }
    this.#updateHud(true);
  }

  /** `miskolc:scale_weighed` (E.5): LED, ding, and the receipt (weigher) or a toast (everyone else). */
  applyScaleWeighed(w: ScaleWeighed): void {
    const zone = this.#scales[w.scale];
    this.audio.sfx('sfx_scale_ding', zone);
    this.audio.sfx('sfx_digital_scale_beep', zone);
    if (this.#selfId !== null && w.total > 0 && w.to.includes(this.#selfId)) this.audio.sfx('sfx_cash_drawer_chime');
    const heard = w.by === this.#selfId || (zone !== undefined && Math.hypot(zone.x - this.#body.x, zone.z - this.#body.z) <= BELA_RANGE_M);
    const bela = heard ? this.#bela.weighed(performance.now(), belaWeighedLine(w, this.#districtClean(4))) : null;
    if (bela) this.#voice.say(bela, BELA_SPEAKER, 2, speakerVoice('bela'));
    this.#econ.showLed(ledKgDg(w), performance.now() + LED_SHOW_MS);
    if (w.by === this.#selfId) {
      this.#scaleWatch.weighed();
      this.#cb.onReceipt(receiptLines(w, this.#economy?.lme ?? null));
      this.audio.sfx('sfx_printer_chatter');
    } else this.#cb.onToast(weighedToast(w));
  }

  /** `miskolc:inspection` (E.5): the fine toast, the funds and the black car. */
  applyInspection(ev: Inspection): void {
    this.#cb.onToast(inspectionToast(ev.fine));
    if (this.#economy) this.#economy.funds = ev.funds;
    this.#hud = { ...this.#hud, teamFunds: ev.funds };
    this.#econ.startCar(performance.now());
    this.audio.sfx('sfx_car_arrive', this.#world.layout?.landmarks.office);
    this.#updateHud(true);
  }

  /** `miskolc:vehicle_update` (F.5): rows, the driver's correction, horn / curb / puncture / stall / tip. */
  applyVehicles(u: VehicleUpdate): void {
    const now = performance.now();
    const ownId = this.#seat?.id ?? null;
    const before = ownId === null ? undefined : this.#vehicles.rows.get(ownId);
    const events = this.#vehicles.applyUpdate(u);
    const own = ownId === null ? undefined : this.#vehicles.rows.get(ownId);
    if (own && this.#drive && this.#seat?.seat === 0) {
      const last = this.#lastSnap;
      // rows carry no seq: a corr row at the pose already snapped to answers a drive sent before that snap
      const stale = last !== null && Math.abs(own.x - last.x) <= 0.01 && Math.abs(own.z - last.z) <= 0.01 && Math.abs(own.rotY - last.rotY) < 1e-4;
      if (own.corr && !stale) {
        // the server refused the move: snap without replay (F.10)
        Object.assign(this.#drive, { x: own.x, z: own.z, rotY: own.rotY, course: own.rotY, v: 0 });
        this.#world.collision.setPathOrigin(own.x, own.z);
        this.#lastSnap = { x: own.x, z: own.z, rotY: own.rotY };
      } else if (!own.corr) this.#lastSnap = null; // an accepted move: the next refusal snaps again
    }
    if (own && before && own.inGarage && own.fuelL > before.fuelL) {
      this.#garageL += own.fuelL - before.fuelL;
      this.#garageAt = now;
    }
    for (const r of events.tipped) {
      this.#tipStart.set(r.id, now);
      this.audio.sfx('sfx_hydraulic_tip', r);
    }
    for (const r of events.stalled) {
      this.audio.sfx('sfx_engine_stall', r);
      if (r.id === ownId) this.#cb.onToast(STALL_TOAST);
    }
    for (const h of events.hit) {
      this.audio.sfx(h.kind === 0 ? 'sfx_curb_thud' : 'sfx_tire_pop', h.row);
      if (h.id === ownId) this.#cb.onToast(h.kind === 0 ? CURB_TOAST : PUNCTURE_TOAST);
    }
    for (const r of events.horn) {
      this.audio.sfx('sfx_ifa_horn', r);
      if (r.id !== ownId && Math.hypot(r.x - this.#body.x, r.z - this.#body.z) <= HORN_RANGE_M) this.#cb.onToast(hornToast(r.type));
    }
    this.#syncSeat(now);
  }

  /** `miskolc:robot_update` (G.5): rows, upgrade bits, voice alerts, beeps, suction and the robot toasts. */
  applyRobots(u: RobotUpdate): void {
    const events = this.#robots.applyUpdate(u);
    const self = this.#selfId;
    const near = (r: Robot, m: number): boolean => Math.hypot(r.x - this.#body.x, r.z - this.#body.z) <= m;
    for (const a of events.alerts) {
      this.#voice.alert({ kind: a.kind, x: a.row.x, z: a.row.z, cmdBy: a.cmdBy }, this.#body, self);
      if (a.kind === 'jammed') {
        this.audio.sfx('sfx_robot_distress', a.row);
        this.#lastDistress = performance.now();
      }
    }
    for (const r of events.blocked) this.audio.sfx('sfx_robot_beep', r);
    for (const r of events.unloading) this.audio.sfx('sfx_dock_suction', r);
    for (const r of events.noHopper) if (near(r, ROBOT_TOAST_RANGE_M)) this.#cb.onToast(NO_HOPPER_TOAST);
    for (const r of events.tether) if (self !== null && r.follow === self) this.#cb.onToast(TETHER_TOAST);
    this.#lastFleet = -Infinity; // the tablet follows at once
  }

  /** Tablet buttons (G.4); a refusal is toasted. */
  robotCommand(cmd: RobotCommandPayload): void {
    const sent = this.#cb.robotCommand(cmd, (ack) => {
      if (!ack.ok && isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
    if (!sent) this.#cb.onToast('Nincs kapcsolat a szerverrel.');
  }

  /** The office's Flotta tab (120). */
  fleetStats(onAck: (ack: FleetStatsAck) => void): boolean {
    return this.#cb.fleetStats(onAck);
  }

  /** Telemetry subscription for the Logisztika tab (D.7: on while it is open). */
  setTelemetry(on: boolean): boolean {
    return this.#cb.logisticsAction({ kind: 'telemetry', on }, parseOkAck, (ack) => {
      if (!ack.ok && isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
  }

  /** CranePanel: the bags in the area (D.4 `crane`). */
  get craneBags(): ReturnType<typeof craneBags> {
    return craneBags(this.#logistics);
  }

  /** CranePanel: moves `bag` to target `to` (0..4). */
  sendCrane(bag: number, to: number): void {
    this.#cb.logisticsAction({ kind: 'crane', bag, to }, parseCraneAck, (ack) => {
      if (ack.ok) this.#cb.onToast(`A daru úton van (${Math.round(ack.durMs / 1000)} mp).`);
      else if (isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
  }

  /** Build mode active (the view hides the pause overlay while the pointer is free). */
  get building(): boolean {
    return this.#build !== null;
  }

  /** The mirror (tests / panels). */
  get logistics(): LogisticsStore {
    return this.#logistics;
  }

  /** `miskolc:clock`: re-anchors the local extrapolation. */
  applyClock(clock: ClockState): void {
    this.#clockState = clock;
    this.#updateHud(true);
  }

  /** `miskolc:weather`: cross-fades fog / rain / wet roads to the new kind. */
  applyWeather(weather: WeatherState): void {
    this.#weatherBlend = nextWeatherBlend(this.#weatherBlend, weather.kind);
    this.#weather = weather;
    this.#updateHud(true);
  }

  /** `miskolc:district_unlocked`: the tape comes down and the hex opens for local prediction. */
  applyDistrictUnlocked(event: DistrictUnlocked): void {
    this.#world.setUnlocked(event.unlockedDistricts);
    this.#updateHud(true);
  }

  /**
   * Hex cleanliness changed (Phase C producer): border colour, beacon mode and the HUD follow; the
   * chime plays when it crosses 90 %.
   */
  setHexCleanliness(id: number, value: number): void {
    const result = this.#world.setHexCleanliness(id, value);
    if (!result) return;
    if (crossesClean(result.previous, result.hex.cleanliness)) this.audio.chime();
    this.#updateHud(true);
  }

  /** Spec 18 brush: cleans the asphalt mask softly around (x, z). */
  paintClean(x: number, z: number, radius: number, strength: number): void {
    this.#world.mask?.paint(x, z, radius, strength);
  }

  /** `miskolc:debris_chunk_update`: mirror, mask cells, kicks, and hex cleanliness (`hx`). */
  applyDebris(update: ChunkUpdate): void {
    const now = performance.now();
    const applied = this.#debris.apply(update, now);
    this.#paint(applied.paint);
    for (const kick of applied.kicks) this.audio.sfx('sfx_can_rattle', { x: kick.toX, z: kick.toZ });
    const repainted = new Set<number>();
    for (const { hexId, c10 } of applied.hx) {
      const result = this.#world.setHexCleanliness(hexId, c10 / 10);
      if (!result) continue;
      if (crossesClean(result.previous, result.hex.cleanliness)) this.audio.chime();
      if (result.repainted) repainted.add(hexId);
    }
    // a hex fill repaints its whole hex: the loaded cells go back on top
    this.#paint(this.#debris.cellsInHexes(repainted, (x, z) => this.#world.hexAt(x, z)?.id ?? null));
    if (applied.hx.length > 0) this.#updateHud(true);
  }

  /** `miskolc:personal_update`: the authoritative tools / pack / stamina / effects. */
  applyPersonal(personal: PersonalState): void {
    const now = performance.now();
    const serverNow = this.#clock.now(now);
    const stench = personal.fx.stench ?? 0;
    if (stench > serverNow && this.#stenchUntil <= serverNow) this.#cb.onToast('Bűz! 10 mp-ig lassabban söpörsz.');
    this.#stenchUntil = stench;
    const prev = this.#tools.personal;
    if (personal.food === 0 && prev.food > 0) this.#cb.onToast(HUNGRY_TOAST);
    if (personal.drink === 0 && prev.drink > 0) this.#cb.onToast(THIRSTY_TOAST);
    if (personal.cash > this.#hud.cash && this.#ready) this.#cb.onFloat('cash', personal.cash - this.#hud.cash);
    this.#tools.setPersonal(personal, now);
    if (!this.#tools.switching) this.#rig.setTool(personal.toolTier);
    if (personal.cash !== this.#hud.cash) {
      this.#hud = { ...this.#hud, cash: personal.cash };
      this.#cb.onHud(this.#hud);
    }
    this.#emitPlayerHud(now, true);
  }

  /** Where E opens a shop (C.7 "Shop"): the office workbench (8 m) and büfé, or a ticket kiosk (4 m). */
  get shopAccess(): { readonly workbench: boolean; readonly kiosk: boolean } {
    const layout = this.#world.layout;
    if (!layout || !this.#debrisOn) return { workbench: false, kiosk: false };
    const { x, z } = this.#body;
    const office = layout.landmarks.office;
    const workbench = Math.hypot(office.x - x, office.z - z) <= WORKBENCH_RADIUS_M;
    const kiosk = workbench || layout.buildings.some((b) => b.kind === 'ticket_kiosk' && Math.hypot(b.x - x, b.z - z) <= KIOSK_RADIUS_M);
    return { workbench, kiosk };
  }

  /** The player's tool state (shop / tests). */
  get personal(): PersonalState {
    return this.#tools.personal;
  }

  /** Rendered debris instances (F3 "total active debris count"). */
  get debrisRendered(): number {
    return this.#debris.renderer.stats.rendered;
  }

  setRtt(ms: number): void {
    this.#rttMs = ms;
  }

  /** `miskolc:voice_shout` (H.8b): heard within 60 m of the shouter (always by the shouter). */
  applyShout(shout: VoiceShout): void {
    const text = SHOUT_LINES[shout.line];
    if (text === undefined || !shoutAudible(shout, this.#body, this.#selfId)) return;
    const own = shout.id === this.#selfId;
    this.#voice.say(text, this.#names.get(shout.id) ?? 'Játékos', own ? 2 : 1, speakerVoice('player', shout.id));
  }

  /** `miskolc:security_update` (I.5). */
  applySecurity(security: RoomSecurity): void {
    this.#applySecurity(security, true);
  }

  #applySecurity(next: RoomSecurity, announce: boolean): void {
    const prev = this.#security;
    this.#security = next;
    if (announce) {
      if (next.hostName !== null && next.hostName !== prev.hostName) this.#cb.onToast(`Új gazda: ${next.hostName}`);
      for (const key of ['guestBuild', 'ignitionLock', 'protectBelts', 'guestRobots'] as const) {
        if (next[key] !== prev[key]) this.#cb.onToast(`Biztonsági beállítás módosítva: ${TOGGLE_LABELS[key]} – ${next[key] ? 'be' : 'ki'}`);
      }
    }
    if (this.#build && buildLocked(next, this.#selfId)) this.#setBuild(null);
    this.#lastFleet = -Infinity; // Géppark owners / locks follow
    this.#cb.onSecurity({ security: next, host: isHost(next, this.#selfId), selfId: this.#selfId, buildLocked: buildLocked(next, this.#selfId), robotsLocked: robotsLocked(next, this.#selfId) });
  }

  /** Szoba tab (I.4): a toggle or the transfer; a refusal is toasted, the ack's payload applies at once. */
  roomSecurity(req: RoomSecurityPayload): void {
    const sent = this.#cb.roomSecurity(req, (ack) => {
      if (ack.ok) this.#applySecurity(ack.security, false);
      else if (isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
    if (!sent) this.#cb.onToast('Nincs kapcsolat a szerverrel.');
  }

  /** `miskolc:district_cleared` (141): funds, banner, fanfare and the fireworks over the district. */
  applyDistrictCleared(ev: DistrictCleared): void {
    if (((this.#cleared >> ev.district) & 1) === 1) return; // once per district per room
    this.#cleared = ev.cleared;
    const before = this.#economy?.funds ?? this.#hud.teamFunds;
    if (ev.teamFunds > before) this.#cb.onFloat('team', ev.teamFunds - before);
    if (this.#economy) this.#economy.funds = ev.teamFunds;
    this.#hud = { ...this.#hud, teamFunds: ev.teamFunds };
    this.#updateHud(true);
    this.audio.sfx('sfx_district_fanfare');
    const layout = this.#world.layout;
    const centres = this.#world.hexes.filter((h) => h.district === ev.district).map((h) => hexToWorld(h.q, h.r));
    const now = performance.now();
    this.#fireworks.start(launchSites(layout?.buildings ?? [], centres, ev.district, (x, z) => this.#world.groundAt(x, z)), now, ev.district + 1);
    this.#cb.onCelebration({ district: ev.district, bonus: ev.bonus });
  }

  /** The M map's layers (144). */
  mapData(): SweepersMapData {
    const serverNow = this.#clock.now(performance.now());
    const vehicles = [...this.#vehicles.rows.values()].map((r) => ({ x: r.x, z: r.z, type: r.type }));
    const robots = [...this.#robots.rows.values()].map((r) => {
      const p = this.#robots.pose(r.id, serverNow);
      return { x: p?.x ?? r.x, z: p?.z ?? r.z, type: r.type };
    });
    const belts = [...this.#logistics.structures.values()].filter((r) => isBeltLike(r.type)).map((r) => {
      const f = footprint(r.type, r.x, r.z, r.rot);
      const cx = (f.x0 + f.x1) / 2;
      const cz = (f.z0 + f.z1) / 2;
      return f.x1 - f.x0 >= f.z1 - f.z0 ? { x0: f.x0, z0: cz, x1: f.x1, z1: cz } : { x0: cx, z0: f.z0, x1: cx, z1: f.z1 };
    });
    return { vehicles, robots, belts, powered: (this.#economy?.grid.st ?? 0) !== 2 };
  }

  /** Connected players other than the viewer (Gazda átadása). */
  roster(): RosterPlayer[] {
    return this.#remotes.snapshots();
  }

  /** Fireworks run (tests). */
  get fireworksActive(): boolean {
    return this.#fireworks.active;
  }

  #driverLocked(id: number): boolean {
    return driverLocked(this.#security, id, this.#selfId, this.#selfId === null ? null : this.#names.get(this.#selfId) ?? null);
  }

  /** The radio runs (tests / HUD). */
  get radioOn(): boolean {
    return this.#radio !== null;
  }

  /** V held (130): the wheel opens; released, the selected sector is shouted (a cancelled release sends nothing). */
  #voiceWheel(down: boolean, released: boolean): void {
    if (down) {
      if (!this.#ready) return;
      this.#wheel = { dx: 0, dy: 0, sector: null };
      this.input.mouseTravel.x = 0;
      this.input.mouseTravel.y = 0;
      this.#cb.onWheel({ sector: null });
      return;
    }
    const w = this.#wheel;
    this.#wheel = null;
    if (!w) return;
    this.#cb.onWheel(null);
    if (!released || w.sector === null) return;
    const sent = this.#cb.sendShout(w.sector, (ack) => {
      if (!ack.ok && isToastable(ack, true)) this.#cb.onToast(ack.error); // the shout bucket refuses silently (H.8b)
    });
    if (!sent) this.#cb.onToast('Nincs kapcsolat a szerverrel.');
  }

  /** The wheel follows the mouse travel while V is held. */
  #wheelTick(): void {
    const w = this.#wheel;
    if (!w) return;
    w.dx = this.input.mouseTravel.x;
    w.dy = this.input.mouseTravel.y;
    const sector = wheelSector(w.dx, w.dy);
    if (sector === w.sector) return;
    w.sector = sector;
    this.#cb.onWheel({ sector });
  }

  /** N while seated in a Lada / IFA (132): local, off on exit. */
  #toggleRadio(): void {
    const row = this.#seat ? this.#vehicles.rows.get(this.#seat.id) : undefined;
    if (!row || !radioVehicle(VEHICLE_TYPES[row.type]?.key)) return;
    if (this.#radio) {
      this.#radioOff();
      return;
    }
    this.#radio = new RadioProgram(performance.now());
    this.#cb.onToast(RADIO_ON_TOAST);
  }

  #radioOff(): void {
    if (!this.#radio) return;
    this.#radio = null;
    this.audio.setRadio(null);
    this.#cb.onToast(RADIO_OFF_TOAST);
  }

  /** Mean cleanliness (%) of a district's hexes, null when it has none. */
  #districtClean(district: number): number | null {
    const hexes = this.#world.hexes.filter((h) => h.district === district);
    return hexes.length === 0 ? null : hexes.reduce((s, h) => s + h.cleanliness, 0) / hexes.length;
  }

  /** The listener follows the camera (121), in first person, the cockpit and the build view alike. */
  #listenerPose(): void {
    const cam = this.#controls.camera;
    const f = this.#fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const u = this.#up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    this.audio.setListenerPose(cam.position.x, cam.position.y, cam.position.z, f.x, f.y, f.z, u.x, u.y, u.z);
  }

  /** Ambient bed + events (H.4), pedestrians (129) and the radio program (132), once per frame. */
  #phaseH(now: number, night: boolean): void {
    this.#wheelTick();
    const { x, z } = this.#body;
    const hex = this.#world.hexAt(x, z);
    let district = hex?.district ?? null;
    if (district === null) {
      // outside the world: the nearest hex's district, quietly
      let best = Infinity;
      for (const h of this.#world.hexes) {
        const c = hexToWorld(h.q, h.r);
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < best) {
          best = d;
          district = h.district;
        }
      }
    }
    const kind = this.#weather.kind;
    if (district !== null) {
      const quiet = hex === null || !this.#world.unlocked.has(district);
      this.audio.setAmbientBed(bedFor(district, { night, drizzle: kind === 'drizzle', smog: kind === 'smog', quiet }));
      const ev = this.#ambient.update(now, district, night, kind === 'drizzle', this.audio.listenerX, this.audio.listenerZ, this.audio.ambientLive);
      if (ev) this.audio.sfx(ev.event.id, { x: ev.x, z: ev.z }, { bus: 'ambient', cents: ev.event.cents ?? 0 });
    }
    const line = this.#pedestrians.update(now, hex?.district ?? null, this.#seat === null);
    if (line) this.#voice.say(line, PEDESTRIAN_SPEAKER, 0, speakerVoice('pedestrian'));
    const radio = this.#radio;
    if (radio) {
      const row = this.#seat ? this.#vehicles.rows.get(this.#seat.id) : undefined;
      if (!row) {
        this.#radioOff();
        return;
      }
      const cue = radio.tick(now);
      if (cue) {
        this.audio.sfx('radio_static', row);
        this.audio.setRadioSeed(cue.segment * 7919 + 1);
        if (cue.news) this.#voice.say(cue.news, RADIO_SPEAKER, 1, speakerVoice('radio'));
      }
      this.audio.setRadio(this.#drive ?? row, cue?.segment ?? 0);
    }
  }

  dispose(): void {
    this.#renderer.renderer.setAnimationLoop(null);
    this.#voice.dispose();
    this.#cancelSelectRetry();
    this.#offAction();
    this.#offToolAction();
    this.input.dispose();
    this.#controls.dispose();
    this.#renderer.canvas.removeEventListener('click', this.#onCanvasClick);
    window.removeEventListener('resize', this.#onWindowResize);
    this.#resizeObserver?.disconnect();
    this.#remotes.dispose();
    this.#rain.dispose();
    this.#debris.dispose();
    this.#logi.dispose();
    this.#econ.dispose();
    this.#vehRender.dispose();
    this.#robotRender.dispose();
    this.#fireworks.dispose();
    this.#life.dispose();
    this.#rig.dispose();
    this.#world.dispose();
    this.#env.dispose();
    this.#scene.clear();
    this.audio.dispose();
    resetWorldUniforms();
    AssetCache.get().releaseGpu(); // before the context goes away; CPU-side assets stay cached
    this.#renderer.dispose();
  }

  #frame(): void {
    const dt = Math.min(this.#frameClock.getDelta(), 0.1);
    const now = performance.now();
    const yaw = this.#controls.yaw;
    const serverNowStart = this.#clock.now(now);
    const kofola = (this.#tools.personal.fx.kofola ?? 0) > serverNowStart;
    const intent = this.#controls.isLocked && this.#ready
      ? { ...this.input.moveIntent(yaw), sprintMul: kofola ? KOFOLA_SPRINT : 1 }
      : { forward: 0, strafe: 0, sprint: false, jump: false, yaw };

    const wasGrounded = this.#body.grounded;
    const prevX = this.#body.x;
    const prevZ = this.#body.z;
    if (this.#seat) this.#ride(dt, serverNowStart);
    else {
      this.#mode = stepBody(this.#body, intent, dt, this.#world.collision);
      if (!wasGrounded && this.#body.grounded) this.audio.land();
      this.#footsteps(Math.hypot(this.#body.x - prevX, this.#body.z - prevZ));
    }

    const beer = (this.#tools.personal.fx.beer ?? 0) > serverNowStart;
    const roll = beer ? BEER_ROLL_RAD * Math.sin(this.#elapsed * Math.PI * 2 * BEER_HZ) : 0;
    this.#controls.update(this.#seat ? this.#eyeFeet(now) : this.#body, this.#mode === 'SPRINT', dt, roll);
    if (this.#build) this.#buildCamera(yaw);
    this.#listenerPose();
    const serverNow = this.#clock.now(now);
    const night = this.#environment(serverNow, dt, now);
    const seated = this.#seated;
    seated.clear();
    for (const r of this.#vehicles.rows.values()) for (const id of r.seats) if (id !== 0) seated.add(id);
    this.#remotes.update(serverNow, dt, seated);
    if (this.#ready) {
      this.#phaseC(now, serverNow, dt, yaw, prevX, prevZ);
      this.#phaseD(now, serverNow, yaw);
      this.#phaseE(now, dt);
      this.#phaseF(now, serverNow, dt);
      this.#phaseG(now, serverNow);
      this.#phaseH(now, night);
      this.#fireworks.update(now, (at) => this.audio.sfx('sfx_firework_pop', at));
      this.#maybeSend(now, yaw);
      this.#updateHud(false);
      this.#radarTick(now, yaw);
      this.#emitPlayerHud(now, false);
    }
    this.#paint(this.#debris.update(this.#controls.camera, now, dt));
    this.#env.updateEnvironment(this.#renderer.renderer, now);
    this.#renderer.beginFrame();
    this.#world.prepare(this.#renderer.renderer);
    this.#renderer.render(this.#scene, this.#controls.camera);
    this.#debugTick(now);
  }

  /** Day/night from the extrapolated server clock, weather fades, LOD, lamps and rain; true at night (lamps on). */
  #environment(serverNow: number, dt: number, now: number): boolean {
    this.#elapsed += dt;
    const clockNow = extrapolateClock(this.#clockState, serverNow);
    const light = lightingAt(this.#clockState, clockNow.timeMs);
    const blend = this.#weatherBlend;
    if (blend.t < 1) this.#weatherBlend = { ...blend, t: Math.min(1, blend.t + dt / WEATHER_FADE_S) };
    const raining = this.#weatherBlend.to === 'drizzle' ? this.#weatherBlend.t : this.#weatherBlend.from === 'drizzle' ? 1 - this.#weatherBlend.t : 0;
    const wetTarget = this.#weather.kind === 'drizzle' ? 1 : 0;
    this.#wetness += (wetTarget - this.#wetness) * Math.min(1, dt / (wetTarget > this.#wetness ? WET_IN_S : WET_OUT_S));
    WORLD_UNIFORMS.uNight.value = 1 - light.daylight;
    WORLD_UNIFORMS.uWetness.value = this.#wetness;
    WORLD_UNIFORMS.uTime.value = this.#elapsed;
    this.#env.follow(this.#body.x, this.#body.y, this.#body.z);
    this.#env.apply(light, this.#weatherBlend);
    const camera = this.#controls.camera;
    this.#world.update({ camera, timeSec: this.#elapsed, now, night: 1 - light.daylight, lampsOn: light.lampsOn, flood: this.#floodPower() });
    this.#rain.update(this.#elapsed, camera.position, raining);
    this.#life.update(serverNow, dt, camera.position, this.#weatherBlend, [this.#body, ...this.#remotes.pins()]);
    return light.lampsOn;
  }

  #paint(cells: readonly CellPaint[]): void {
    if (cells.length > 0) this.#world.mask?.paintCells(cells);
  }

  /** Tool uses, kicks, hazards, the detector and the rig, once per frame. */
  #phaseC(now: number, serverNow: number, dt: number, yaw: number, prevX: number, prevZ: number): void {
    const stench = (this.#tools.personal.fx.stench ?? 0) > serverNow;
    this.#rig.setTool(this.#tools.tool);
    this.#rig.update({ dt, time: this.#elapsed, moving: this.#mode !== 'IDLE', sprint: this.#mode === 'SPRINT', animSpeed: stench ? 0.5 : 1 });
    const surface = this.#world.collision.surfaceAt(this.#body.x, this.#body.z);
    const inAcid = surface === 'acid';
    if (inAcid && !this.#inAcid) {
      this.audio.sfx('sfx_acid_sizzle');
      if (this.#debrisOn && now - this.#lastAcidToast >= ACID_TOAST_MS) {
        this.#lastAcidToast = now;
        this.#cb.onToast('Sav! −20 állóképesség');
      }
    }
    this.#inAcid = inAcid;
    if (!this.#debrisOn) return;
    if (this.#controls.isLocked && this.#build === null && this.#carry === 0 && this.#seat?.seat !== 0) this.#useTools(now, yaw, stench);
    if (dt > 0) this.#kicks(now, (this.#body.x - prevX) / dt, (this.#body.z - prevZ) / dt);
    if (this.#tools.tool === 6) {
      const interval = detectorInterval(nearestBuriedCopper(this.#debris.store, this.#body.x, this.#body.z, 6));
      if (interval !== null && now - this.#lastDetectorClick >= interval * 1000) {
        this.#lastDetectorClick = now;
        this.audio.sfx('sfx_detector_click');
      }
    }
  }

  #useTools(now: number, yaw: number, stench: boolean): void {
    const primary = this.input.isDown('primaryUse');
    const secondary = this.input.isDown('secondaryUse');
    if ((!primary && !secondary) || !this.#cb.canSend()) return;
    const alt = !primary;
    const use = this.#tools.tryUse(alt, now, this.#mode);
    if (!use.ok) {
      if (use.reason === 'exhausted' && now - this.#lastExhaustedToast >= EXHAUSTED_TOAST_MS) {
        this.#lastExhaustedToast = now;
        this.#cb.onToast(SWEEPERS_ERRORS.exhausted);
      }
      return;
    }
    const { x, z } = this.#body;
    const prediction: UsePrediction = alt
      ? { cells: [], items: [] }
      : predictUse(this.#debris.store, {
        tool: use.tool,
        x,
        z,
        rotY: yaw,
        personal: this.#tools.personal,
        stench,
        drizzle: this.#weather.kind === 'drizzle',
        surfaceAt: (px, pz) => this.#world.collision.surfaceAt(px, pz),
        districtAt: (px, pz) => this.#world.hexAt(px, pz)?.district ?? null,
        isLocked: (px, pz) => this.#world.collision.isLocked(px, pz)
      });
    const seq = use.seq;
    this.#paint(this.#debris.prediction.begin(seq, prediction.items, prediction.cells, now));
    const sent = this.#cb.sendSweep({ seq, tool: use.tool, alt: alt ? 1 : 0, x, z, rotY: yaw }, (ack) => this.#onSweepAck(seq, use.tool, ack));
    if (!sent) {
      this.#paint(this.#debris.prediction.ack(seq, null));
      return;
    }
    this.#lastUseAt = now;
    this.#tie.cancel(); // a tool use cancels the tie (D.7)
    this.#rig.use(alt);
    this.#useEffects(use.tool, alt, x, z, yaw, prediction);
  }

  /** Sound and particles of one use (the server decides what really happened). */
  #useEffects(tool: number, alt: boolean, x: number, z: number, yaw: number, prediction: UsePrediction): void {
    const spec = toolSpec(tool);
    if (!spec) return;
    const f = forwardOf(yaw);
    const ground = this.#world.groundAt(x, z);
    if (isBroom(tool) || tool === 6) {
      if (alt) return;
      const head = { x: x + f.x * spec.reach, z: z + f.z * spec.reach };
      const hex = this.#world.hexAt(head.x, head.z);
      const s = this.#world.collision.surfaceAt(head.x, head.z);
      const heavy = this.#weather.kind === 'drizzle' || hex?.district === 3 || s === 'wet' || s === 'mud' || s === 'grease';
      this.audio.sfx(heavy ? 'sfx_broom_gravel' : 'sfx_broom_scratch_asphalt');
      if (prediction.cells.length > 0) this.#debris.particles.puff({ x: head.x, y: this.#world.groundAt(head.x, head.z) + 0.05, z: head.z }, Math.min(14, 4 + prediction.cells.length));
      this.#life.fx?.dust({ x: head.x, y: this.#world.groundAt(head.x, head.z) + 0.05, z: head.z }, 6);
      return;
    }
    const nozzle = { x: x + f.x * 0.9, y: ground + 0.35, z: z + f.z * 0.9 };
    if (tool === 4) {
      this.audio.sfx('sfx_leaf_blower_2t');
      if (!alt) this.#debris.particles.blow(nozzle, f, spec.reach, 10);
      if (!alt) this.#life.fx?.dust({ x: nozzle.x + f.x * spec.reach * 0.7, y: ground + 0.1, z: nozzle.z + f.z * spec.reach * 0.7 }, 8);
    } else if (tool === 5) {
      this.audio.sfx('sfx_vacuum_hum_loop');
      if (alt) {
        this.#debris.particles.blow(nozzle, f, 2, 8);
        return;
      }
      const sources = prediction.cells.slice(0, 16).map((c) => {
        const p = this.#debris.store.paintFromStore(c.chunk, c.idx);
        return p ? { x: p.x, y: this.#world.groundAt(p.x, p.z) + 0.03, z: p.z } : nozzle;
      });
      this.#debris.particles.pull(sources, nozzle);
      this.#life.fx?.pickup(sources, nozzle);
    } else if (tool === HAND_TOOL && alt) {
      this.audio.sfx('sfx_can_crunch');
    }
  }

  #onSweepAck(seq: number, tool: number, ack: SweepAck): void {
    if (!ack.ok) {
      this.#paint(this.#debris.prediction.ack(seq, null));
      if (isToastable(ack, true)) this.#cb.onToast(ack.error);
      return;
    }
    for (const id of ack.items) {
      const item = this.#debris.store.item(id);
      if (!item) continue;
      if (isJackpot(item.kind)) this.#cb.onToast(`Kincs! ${ITEM_NAMES[item.kind]}`);
      const can = item.kind === 'can' ? this.#pedestrians.canPickup(performance.now(), this.#world.hexAt(item.x, item.z)?.district ?? null) : null;
      if (can) this.#voice.say(can, PEDESTRIAN_SPEAKER, 0, speakerVoice('pedestrian'));
      this.audio.sfx(item.kind === 'can' || item.kind === 'cabbage' ? 'sfx_metal_clink' : 'sfx_copper_heavy_thud', { x: item.x, z: item.z });
    }
    if (tool === 5 && ack.kg > 0) this.audio.sfx('sfx_vacuum_slurp');
    this.#paint(this.#debris.prediction.ack(seq, ack.items));
  }

  /** Kick contact (37): the server decides the rest point; the roll arrives as `kicks`. */
  #kicks(now: number, vx: number, vz: number): void {
    if (Math.hypot(vx, vz) <= KICK_MIN_SPEED || !this.#cb.canSend()) return;
    this.#kickTimes = this.#kickTimes.filter((at) => now - at < 1000);
    if (this.#kickTimes.length >= KICKS_PER_S) return;
    const { x, z } = this.#body;
    let nearest: { id: number; d: number } | null = null;
    for (const id of this.#debris.store.hash.near(x, z, KICK_RADIUS_M)) {
      const item = this.#debris.store.item(id);
      if (!item || item.kind !== 'can' || item.stuck || this.#debris.store.isHidden(id)) continue;
      const d = Math.hypot(item.x - x, item.z - z);
      if (d > KICK_RADIUS_M || now - (this.#kicked.get(id) ?? -Infinity) < KICK_COOLDOWN_MS) continue;
      if (!nearest || d < nearest.d) nearest = { id, d };
    }
    if (!nearest) return;
    this.#kicked.set(nearest.id, now);
    this.#kickTimes.push(now);
    this.#cb.sendAction({ kind: 'kick', id: nearest.id, vx, vz }, () => undefined); // a refused kick is silent
    if (this.#kicked.size > 256) for (const [id, at] of this.#kicked) if (now - at >= KICK_COOLDOWN_MS) this.#kicked.delete(id);
  }

  /** Hotbar keys (60), G (dump) and the Phase D keys (Q, E, B, R, PgUp/PgDn, wheel, Esc, LMB/RMB in build mode). */
  #toolAction(action: InputAction): void {
    if (!this.#ready) return;
    if (action === 'togglePda' || action === 'toggleMap') {
      // the panels close themselves (Tab / M / Esc); build mode keeps the pointer and the keys
      // M is an "always" key: it opens nothing while the pointer is free (pause screen, another panel)
      if (!this.#build && this.#controls.isLocked) this.#cb.onPanel(action === 'togglePda' ? 'pda' : 'map');
      return;
    }
    if (action === 'radio') {
      this.#toggleRadio();
      return;
    }
    if (this.#seat && this.#vehicleKey(action, this.#seat.id)) return;
    if (action === 'interact') {
      this.#interact();
      return;
    }
    if (action === 'rotateBuild' && !this.#build && this.#repair()) return;
    if (this.#logisticsAction(action) || !this.#debrisOn) return;
    if (action === 'dumpPack') {
      this.#cb.sendAction({ kind: 'dump' }, (ack) => {
        if (ack.ok) this.#cb.onToast(ack.hopperKg !== undefined ? `Garatba ürítve: ${formatKg(ack.hopperKg)} kg` : ack.bedKg !== undefined ? `Platóra ürítve – a platón ${formatKg(ack.bedKg)} kg` : 'Kiborítottad a hátizsákot.');
        else if (isToastable(ack, false)) this.#cb.onToast(ack.error);
      });
      return;
    }
    const slot = hotbarSlot(action);
    if (slot === null) return;
    const p = this.#tools.personal;
    if (slot === BAG_SLOT) {
      this.#bagTier = nextBagTier(p.bags, shownBagTier(p.bags, this.#bagTier));
      this.#emitPlayerHud(performance.now(), true);
      return;
    }
    if (this.#carry !== 0) {
      this.#cb.onToast(SWEEPERS_ERRORS.handsFull); // tools are locked while carrying (D.7)
      return;
    }
    this.#tie.cancel();
    const choice = chooseSlot(slot, p.owned, this.#tools.tool);
    if (choice.kind === 'unowned') {
      this.#cb.onToast(SWEEPERS_ERRORS.notOwned);
      return;
    }
    if (choice.kind !== 'select' || this.#tools.switching) return;
    const tool = choice.tool;
    if (!this.#sendSelect(tool, true)) return;
    this.#tools.beginSelect(tool);
    this.#rig.setTool(tool);
    this.#emitPlayerHud(performance.now(), true);
  }

  /** Sends `select`; a rate-limited one (the bucket is shared with kicks) is retried once, silently. */
  #sendSelect(tool: number, retry: boolean): boolean {
    return this.#cb.sendAction({ kind: 'select', tool }, (ack) => {
      if (retry && !ack.ok && ack.code === RATE_LIMITED_CODE) {
        this.#selectRetry = setTimeout(() => {
          this.#selectRetry = null;
          if (!this.#sendSelect(tool, false)) this.#endSelect(false);
        }, SELECT_RETRY_MS);
        return;
      }
      this.#endSelect(ack.ok);
      if (!ack.ok && isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
  }

  #endSelect(ok: boolean): void {
    this.#tools.endSelect(ok, performance.now());
    this.#rig.setTool(this.#tools.tool);
    this.#emitPlayerHud(performance.now(), true);
  }

  #cancelSelectRetry(): void {
    if (this.#selectRetry !== null) clearTimeout(this.#selectRetry);
    this.#selectRetry = null;
  }

  /** Follows the server's seat rows: boards a seat it gives us (reconnect), leaves one it took away. */
  #syncSeat(now: number): void {
    const self = this.#selfId;
    const found = self === null ? null : this.#vehicles.seatOf(self);
    const s = this.#seat;
    if (found && (!s || s.id !== found.row.id || s.seat !== found.seat)) this.#board(found.row.id, found.seat, now);
    else if (!found && s) this.#unseat();
  }

  /** Takes a seat: the driver predicts from the row; the camera lerps into the seat (98). */
  #board(id: number, seat: number, now: number): void {
    const row = this.#vehicles.rows.get(id);
    if (!row) return;
    this.#seat = { id, seat };
    this.#tie.cancel();
    this.#drive = seat === 0 ? newVehicleBody(row.x, row.z, row.rotY) : null;
    this.#lastSnap = null;
    this.#lastDrive.at = -Infinity;
    const cam = this.#controls.camera.position;
    this.#camFrom = { x: cam.x, y: cam.y - EYE_HEIGHT, z: cam.z, at: now };
    if (seat === 0) {
      this.#controls.setYaw(row.rotY);
      this.#world.collision.setPathOrigin(row.x, row.z);
      const start = START_SFX[row.type];
      if (start && !row.stalled) {
        if (row.type === 2) this.audio.sfx('sfx_simson_kick');
        this.audio.sfx(start);
      }
    }
    this.#engineSince = now;
    this.#mode = 'IDLE';
  }

  #unseat(): void {
    this.#seat = null;
    this.#drive = null;
    this.#camFrom = null;
    this.audio.setEngine(null, 0);
    this.#radioOff();
    this.#body.vy = 0;
    this.#prediction.reset(this.#body);
    this.#world.collision.setPathOrigin(this.#body.x, this.#body.z);
    this.#lastSent.at = -Infinity;
  }

  /** The motion world of a vehicle: its body circle slides, its end circles must stay out of walls (F.2). */
  #vehicleWorld(t: VehicleType): VehicleWorld {
    const c = this.#world.collision;
    return {
      resolve: (fx, fz, tx, tz, r) => c.resolve(fx, fz, tx, tz, r),
      blocked: (x, z, rotY) => endCircles(t, { x, z, rotY }).some((p) => c.blockingAt(p.x, p.z, t.r).length > 0)
    };
  }

  /** Seated frame: the driver steps the model, everyone's feet follow the seat (98). */
  #ride(dt: number, serverNow: number): void {
    const s = this.#seat;
    const row = s ? this.#vehicles.rows.get(s.id) : undefined;
    const t = row ? VEHICLE_TYPES[row.type] : undefined;
    if (!s || !row || !t) {
      this.#unseat();
      return;
    }
    this.#mode = 'IDLE';
    let pose: { readonly x: number; readonly z: number; readonly rotY: number } | null = null;
    const drive = this.#drive;
    if (s.seat === 0 && drive) {
      const on = this.#controls.isLocked && this.#build === null;
      const key = (a: InputAction): number => (on && this.input.isDown(a) ? 1 : 0);
      const input = { throttle: key('moveForward') - key('moveBack'), steer: key('moveLeft') - key('moveRight') };
      this.#throttle = input.throttle;
      const yaw0 = drive.rotY;
      stepVehicle(drive, t, row, input, dt, this.#vehicleWorld(t), !t.manual && row.fuelL <= 0);
      this.#controls.setYaw(this.#controls.yaw + (drive.rotY - yaw0)); // the view turns with the vehicle
      pose = drive;
    } else pose = this.#vehicles.pose(row.id, serverNow);
    if (!pose) return;
    const seat = t.seats[s.seat] ?? t.seats[0];
    const o = vehicleToWorld(seat?.x ?? 0, seat?.z ?? 0, pose.rotY);
    const ground = this.#world.collision.terrain(pose.x, pose.z);
    Object.assign(this.#body, { x: pose.x + o.x, y: ground + (seat?.y ?? 0), z: pose.z + o.z, vy: 0, grounded: true });
  }

  /** Feet for the camera: the seat eye of a motor vehicle (sitting), standing behind a cart; lerped 400 ms after boarding. */
  #eyeFeet(now: number): { x: number; y: number; z: number } {
    const row = this.#seat ? this.#vehicles.rows.get(this.#seat.id) : undefined;
    const sitting = row !== undefined && !(VEHICLE_TYPES[row.type]?.manual ?? true);
    const f = this.#seatFeet;
    f.x = this.#body.x;
    f.y = this.#body.y + (sitting ? SEATED_EYE_M - EYE_HEIGHT : 0);
    f.z = this.#body.z;
    const from = this.#camFrom;
    if (from) {
      const k = Math.min(1, (now - from.at) / SEAT_LERP_MS);
      f.x = from.x + (f.x - from.x) * k;
      f.y = from.y + (f.y - from.y) * k;
      f.z = from.z + (f.z - from.z) * k;
      if (k >= 1) this.#camFrom = null;
    }
    return f;
  }

  /** `vehicle_drive` at ≤ 20 Hz (F.7); a keepalive while standing still. */
  #sendDrive(now: number, d: VehicleBody): void {
    if (!this.#driveLimiter.ready(now)) return;
    const last = this.#lastDrive;
    const changed = Math.abs(d.x - last.x) > 0.005 || Math.abs(d.z - last.z) > 0.005 || Math.abs(d.rotY - last.rotY) > 0.002;
    if (!changed && now - last.at < KEEPALIVE_MS) return;
    this.#driveSeq += 1;
    this.#lastDrive = { x: d.x, z: d.z, rotY: d.rotY, at: now };
    this.#world.collision.setPathOrigin(d.x, d.z);
    this.#cb.sendDrive({ seq: this.#driveSeq, x: d.x, y: this.#world.collision.terrain(d.x, d.z), z: d.z, rotY: d.rotY });
  }

  /** Seated keys (F.7): E exit, Space tip, L lights, K beacon, H horn; R / Q / B do nothing; true when the key was taken. */
  #vehicleKey(action: InputAction, id: number): boolean {
    const row = this.#vehicles.rows.get(id);
    const refuse = (ack: { readonly ok: true } | Refusal): void => {
      if (!ack.ok && isToastable(ack, false)) this.#cb.onToast(ack.error);
    };
    switch (action) {
      case 'interact':
        this.#cb.vehicleAction({ kind: 'exit' }, parseExitAck, (ack) => {
          if (!ack.ok) return refuse(ack);
          Object.assign(this.#body, { x: ack.x, y: this.#world.collision.support(ack.x, ack.z), z: ack.z });
          this.#unseat();
        });
        return true;
      case 'jump':
        this.#cb.vehicleAction({ kind: 'tip' }, parseTipAck, (ack) => (ack.ok ? this.#cb.onToast(tipToast(ack.into, ack.kg)) : refuse(ack)));
        return true;
      case 'headlights': {
        const mode = row?.lights === 0 ? 1 : row?.lights === 1 ? 2 : 0; // off → low → high → off
        this.#cb.vehicleAction({ kind: 'lights', mode }, parseOkAck, refuse);
        return true;
      }
      case 'beacon':
        this.#cb.vehicleAction({ kind: 'beacon', on: !(row?.beacon ?? false) }, parseOkAck, refuse);
        return true;
      case 'horn':
        this.#cb.vehicleAction({ kind: 'horn' }, parseOkAck, refuse);
        return true;
      case 'rotateBuild': // review L1/L2: no repair, tie or build mode from a seat
      case 'tieBag':
      case 'toggleBuild':
        return true;
      default:
        return false;
    }
  }

  /** R on foot (103): repairs the nearest damaged, stopped vehicle in reach; false when none. */
  #repair(): boolean {
    const id = nearestRepairable(this.#vehicles.rows.values(), this.#body.x, this.#body.z);
    if (id === null) return false;
    const name = VEHICLE_TYPES[this.#vehicles.rows.get(id)?.type ?? -1]?.name ?? '';
    this.#cb.vehicleAction({ kind: 'repair', id }, parseRepairAck, (ack) => {
      if (!ack.ok) {
        if (isToastable(ack, false)) this.#cb.onToast(ack.error);
        return;
      }
      this.#cb.onToast(`Megjavítva: ${name}`);
      if (this.#economy) this.#economy.funds = ack.teamFunds;
      this.#hud = { ...this.#hud, teamFunds: ack.teamFunds };
      this.#updateHud(true);
    });
    return true;
  }

  /** Vehicle visuals, engine, smoke, brushes and the dash, once per frame (Phase F). */
  #phaseF(now: number, serverNow: number, dt: number): void {
    const own = this.#seat;
    const poses: VehiclePose[] = [];
    const remote: RemoteEngine[] = [];
    for (const row of this.#vehicles.rows.values()) {
      const drive = own?.id === row.id ? this.#drive : null;
      const p = drive ?? this.#vehicles.pose(row.id, serverNow);
      if (!p) continue;
      let odo = drive?.odo ?? 0;
      if (!drive) {
        const o = this.#odo.get(row.id) ?? { x: p.x, z: p.z, odo: 0 };
        o.odo += Math.hypot(p.x - o.x, p.z - o.z);
        o.x = p.x;
        o.z = p.z;
        this.#odo.set(row.id, o);
        odo = o.odo;
      }
      const started = this.#tipStart.get(row.id);
      const tip = started === undefined ? null : (now - started) / VEHICLE.tipMs;
      if (tip !== null && tip > 1 && !row.tipping) this.#tipStart.delete(row.id);
      poses.push({ row, x: p.x, y: this.#world.collision.terrain(p.x, p.z), z: p.z, rotY: p.rotY, pitch: drive?.pitch ?? 0, roll: drive?.roll ?? 0, odo, tip });
      const speed = drive ? Math.abs(drive.v) : row.v;
      this.#vehicleSounds(row, p, drive, speed, now, dt, remote);
      // Simson blue two-stroke smoke (93)
      if (row.type === 2 && speed > 0.5 && now - this.#lastSmoke >= SMOKE_EVERY_MS) {
        this.#lastSmoke = now;
        const t = VEHICLE_TYPES[2];
        const rear = vehicleToWorld(0.3, (t?.l ?? 2.6) / 2, p.rotY);
        this.#debris.particles.puff({ x: p.x + rear.x, y: this.#world.groundAt(p.x, p.z) + 0.4, z: p.z + rear.z }, 3, 0x6f8fd8);
      }
    }
    this.#vehRender.update(poses, own?.id ?? null, this.#body.x, this.#body.z, this.#elapsed);
    this.#life.vehicles(poses, dt);
    const row = own ? this.#vehicles.rows.get(own.id) : undefined;
    const t = row ? VEHICLE_TYPES[row.type] : undefined;
    const drive = this.#drive;
    const speed = drive ? Math.abs(drive.v) : row?.v ?? 0;
    const engine = row && t && own?.seat === 0 && !row.stalled ? engineOf(row.type) : null;
    const top = t ? vehicleTop(t, row?.punct ?? false) : 1;
    this.audio.setEngine(engine, t ? speed / top : 0, drive ?? row);
    this.audio.setRemoteEngines(remote, dt);
    // Lada backfire on a throttle lift above half of top speed (H.2)
    if (row?.type === LADA_TYPE && drive && this.#throttle <= 0 && this.#prevThrottle > 0 && speed > top / 2 && now - this.#lastBackfire >= BACKFIRE_GAP_MS && Math.random() < BACKFIRE_CHANCE) {
      this.#lastBackfire = now;
      this.audio.sfx('sfx_backfire', drive);
    }
    this.#prevThrottle = drive ? this.#throttle : 0;
    if (row && own?.seat === 0 && t?.brushW !== null && speed > 1 && now - this.#lastBrush >= BRUSH_EVERY_MS) {
      this.#lastBrush = now;
      this.audio.sfx('sfx_brush_whirr');
    }
    if (this.#garageL > 0 && now - this.#garageAt >= GARAGE_TOAST_MS) {
      this.#cb.onToast(fuelToast(this.#garageL, Math.round(this.#garageL * GARAGE.ftPerL)));
      this.#garageL = 0;
    }
    if (now - this.#lastVehicleHud < VEHICLE_HUD_INTERVAL_MS) return;
    this.#lastVehicleHud = now;
    const dash = row && own ? dashValues(row, speed, now - this.#engineSince, own.seat === 0) : null;
    // the same target E picks (#interact): seat 0 first, the server decides the lock
    const near = own ? null : nearestEnterable(this.#vehicles.rows.values(), this.#body.x, this.#body.z);
    const prompt = own ? null : nearestRepairable(this.#vehicles.rows.values(), this.#body.x, this.#body.z) !== null ? REPAIR_PROMPT
      : near ? ignitionPrompt(this.#vehicles.rows.get(near.id), near.seat, this.#driverLocked(near.id)) : null;
    const hud: SweepersVehicleHud = { dash, prompt, owned: this.#vehicles.ownedTypes };
    const key = JSON.stringify(hud);
    if (key === this.#vehicleHudKey) return;
    this.#vehicleHudKey = key;
    this.#cb.onVehicle(hud);
  }

  /** Others' engine loops (collected into `remote`), the IFA air brake and reverse beeper (H.2 / H.3). */
  #vehicleSounds(row: Vehicle, p: { readonly x: number; readonly z: number; readonly rotY: number }, drive: VehicleBody | null, speed: number, now: number, dt: number, remote: RemoteEngine[]): void {
    const st = this.#vehAudio.get(row.id) ?? { armed: false, beep: -Infinity, x: p.x, z: p.z };
    const kind = engineOf(row.type);
    const t = VEHICLE_TYPES[row.type];
    if (!drive && kind && t && (row.seats[0] ?? 0) !== 0 && !row.stalled) remote.push({ id: row.id, kind, speed01: speed / vehicleTop(t, row.punct), x: p.x, z: p.z });
    if (row.type === IFA_TYPE) {
      if (speed >= AIR_BRAKE_FROM) st.armed = true;
      else if (st.armed && speed < AIR_BRAKE_TO) {
        st.armed = false;
        this.audio.sfx('sfx_air_brake', p);
      }
      // reversing: the own body's signed speed, else the interpolated motion against the heading
      const f = vehicleToWorld(0, -1, p.rotY);
      const back = drive ? drive.v < -REVERSE_MIN : dt > 0 && ((p.x - st.x) * f.x + (p.z - st.z) * f.z) / dt < -REVERSE_MIN;
      if (back && now - st.beep >= BEEPER_MS) {
        st.beep = now;
        this.audio.sfx('sfx_reverse_beeper', p);
      }
    }
    st.x = p.x;
    st.z = p.z;
    this.#vehAudio.set(row.id, st);
  }

  /** Robot visuals, distress chime, motor and the tablet HUD, once per frame (Phase G). */
  #phaseG(now: number, serverNow: number): void {
    const poses: RobotPose[] = [];
    let hazardNear = false;
    let motor: Robot | null = null;
    let motorD = MOTOR_RANGE_M;
    for (const row of this.#robots.rows.values()) {
      const p = this.#robots.pose(row.id, serverNow);
      if (!p) continue;
      poses.push({ row, x: p.x, y: this.#world.collision.terrain(p.x, p.z), z: p.z, rotY: p.rotY });
      const d = Math.hypot(p.x - this.#body.x, p.z - this.#body.z);
      if (row.hazard && d <= DISTRESS_RANGE_M) hazardNear = true;
      if (isActiveState(row.state) && !row.blocked && d <= motorD) {
        motor = row;
        motorD = d;
      }
    }
    this.#robotRender.update(poses, this.#elapsed);
    if (hazardNear && now - this.#lastDistress >= DISTRESS_MS) {
      this.#lastDistress = now;
      this.audio.sfx('sfx_robot_distress');
    }
    if (motor && now - this.#lastMotor >= MOTOR_EVERY_MS) {
      this.#lastMotor = now;
      this.audio.sfx('sfx_robot_motor', motor);
    }
    if (now - this.#lastFleet < FLEET_HUD_INTERVAL_MS) return;
    this.#lastFleet = now;
    const rows = [...this.#robots.rows.values()];
    const used = this.#robots.usedDocks;
    const docks = [...this.#logistics.structures.values()].filter((s) => s.type === T_DOCK);
    const hud: SweepersFleetHud = {
      rows: tabletRows(rows, (x, z) => {
        const hex = this.#world.hexAt(x, z);
        return hex ? DISTRICT_NAMES[hex.district] ?? null : null;
      }),
      robots: rows,
      upg: this.#robots.upg,
      counts: ROBOT_TYPES.map((_, type) => this.#robots.countOf(type)),
      freeDocks: docks.filter((s) => !used.has(s.id)).length,
      vehicles: pdaVehicleRows([...this.#vehicles.rows.values()], this.#names, this.#security)
    };
    const key = JSON.stringify(hud.rows) + JSON.stringify(hud.vehicles) + hud.upg + hud.counts.join() + hud.freeDocks + rows.map((r) => `${r.x},${r.z},${r.zone?.r ?? 0}`).join();
    if (key === this.#fleetKey) return;
    this.#fleetKey = key;
    this.#cb.onFleet(hud);
  }

  #applyLogisticsInit(init: LogisticsInit | null, serverTime: number): void {
    this.#logisticsOn = init !== null;
    this.#logistics.applyInit(init, this.#world.layout?.landmarks.hopper ?? null, serverTime);
    this.#structVersion = -1;
  }

  #applyEconomyInit(init: EconomyInit | null): void {
    this.#economy = init ? { ...init } : null;
    this.#logistics.pf = init?.grid.pf ?? 1;
    const layout = this.#world.layout;
    this.#scales = layout ? scaleZones(layout.landmarks.weighbridge) : [];
    this.#econ.setLayout(init ? layout : null, (x, z) => this.#world.groundAt(x, z));
    if (init) this.#econ.setTicker(tickerText(init.lme));
    this.#scaleRing = null;
    this.#greaseNear = false;
    this.#smoking = new Set([...this.#logistics.structures.values()].filter((r) => r.smoking).map((r) => r.id));
  }

  /** The scale ring, smoke toasts and the economy visuals, once per frame (Phase E). */
  #phaseE(now: number, dt: number): void {
    const e = this.#economy;
    if (!e) return;
    const { x, z } = this.#body;
    const p = this.#tools.personal;
    const scale = scaleAt(this.#scales, x, z);
    const zone = scale === null ? undefined : this.#scales[scale];
    if (scale !== null && this.#onScale === null) {
      const greet = this.#bela.greet(now);
      if (greet) this.#voice.say(greet, BELA_SPEAKER, 2, speakerVoice('bela'));
    }
    this.#onScale = scale;
    const seated = this.#seat ? this.#vehicles.rows.get(this.#seat.id) : undefined;
    const goods = p.pack.kg + p.buf.kg > 0 || p.pack.jackpots.length > 0 || this.#carry !== 0 || (seated !== undefined && (seated.bedKg > 0 || seated.bags > 0))
      || (zone !== undefined && [...this.#logistics.bags.values()].some((b) => b.st === 0 && inZone(zone, b.x, b.z)));
    const ring = this.#scaleWatch.update(scale, x, z, now, goods);
    this.#scaleRing = ring === null ? null : Math.round(ring * 20) / 20;
    this.#greaseNear = nearestGreasePoint(this.#logistics.structures.values(), x, z) !== null;
    const smoking = new Set<number>();
    for (const r of this.#logistics.structures.values()) {
      if (!r.smoking) continue;
      smoking.add(r.id);
      if (!this.#smoking.has(r.id) && Math.hypot(r.x - x, r.z - z) <= SMOKE_RANGE_M) this.#cb.onToast(SMOKE_TOAST);
    }
    this.#smoking = smoking;
    this.#econ.update({ now, dt, timeSec: this.#elapsed, ground: (gx, gz) => this.#world.groundAt(gx, gz), structures: this.#logistics.structures.values(), genOn: e.grid.genOn });
  }

  /** Office floodlight power from the grid (84): off in a blackout, flickering in a brownout. */
  #floodPower(): number {
    const grid = this.#economy?.grid;
    if (!grid) return 1;
    const v = gridVisual(grid);
    if (!v.floodlights) return 0;
    return v.flicker && Math.sin(this.#elapsed * 23) * Math.sin(this.#elapsed * 7.3) > 0.35 ? 0.2 : 1;
  }

  /** Bags, belts, ties, throws, the build ghost and the jam buzzer, once per frame (Phase D). */
  #phaseD(now: number, serverNow: number, yaw: number): void {
    // the combined collider index follows the structure set (D.2); the crane legs only when the server runs logistics
    if (this.#structVersion !== this.#logistics.version) {
      this.#structVersion = this.#logistics.version;
      const layout = this.#world.layout;
      this.#world.collision.setStructureColliders(layout && this.#logisticsOn ? structureColliders(this.#logistics.structures.values(), (x, z) => this.#world.groundAt(x, z)) : []);
    }
    this.#rig.root.visible = this.#carry === 0;
    if (!this.#logisticsOn) return;
    const { x, z } = this.#body;
    const tie = this.#tie.update(x, z, now);
    if (tie !== null && tie !== 'cancelled') this.#sendTie(tie);
    const charging = this.#carry !== 0 && this.#build === null && this.input.isDown('primaryUse');
    this.#logi.setArc(charging ? simulateThrow(this.#throwWorld(), this.#body, yaw, chargePower(this.input.heldFor('primaryUse')), this.#pitch()).points : null);
    if (this.#build) this.#updateGhost();
    const jam = nearestJam(this.#logistics, x, z);
    if (jam && jam.d <= BUZZER_RANGE_M && now - this.#lastBuzzer >= BUZZER_MS) {
      this.#lastBuzzer = now;
      this.audio.sfx('sfx_buzzer_alarm', this.#logistics.structures.get(jam.id));
    }
    this.#logi.update({ serverNow, ground: (gx, gz) => this.#world.groundAt(gx, gz), carried: this.#carried(yaw), pf: this.#logistics.pf }, this.#elapsed);
  }

  /** Bags in hands: this player's in front of the camera, the others' at their figure. */
  #carried(yaw: number): CarriedBag[] {
    const out: CarriedBag[] = [];
    const { x, y, z } = this.#body;
    if (this.#carry !== 0) out.push({ id: this.#carry, x: x - Math.sin(yaw) * 0.45, y: y + 0.75, z: z - Math.cos(yaw) * 0.45, rotY: yaw });
    for (const pin of this.#remotes.pins()) {
      const id = this.#carriers.get(pin.id);
      if (id !== undefined) out.push({ id, x: pin.x - Math.sin(pin.rotY) * 0.35, y: this.#world.groundAt(pin.x, pin.z) + 0.7, z: pin.z - Math.cos(pin.rotY) * 0.35, rotY: pin.rotY });
    }
    return out;
  }

  #pitch(): number {
    return this.#euler.setFromQuaternion(this.#controls.camera.quaternion, 'YXZ').x;
  }

  #throwWorld(): ReturnType<typeof throwWorld> {
    const collision = this.#world.collision;
    return throwWorld({
      store: this.#logistics,
      ground: (x, z) => this.#world.groundAt(x, z),
      isLocked: (x, z) => collision.isLocked(x, z),
      collidersAt: (x, z) => collision.collidersAt(x, z)
    });
  }

  #sendTie(tier: number): void {
    this.#cb.tieBag(tier, (ack) => {
      if (ack.ok) this.#cb.onToast(`Bezsákolva: ${formatKg(ack.kg)} kg (${BAG_TIERS[ack.tier]?.name ?? ''})`);
      else if (isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
  }

  /** LMB released while carrying: the throw (a hold < 0.2 s drops, D.7). */
  #primaryUp(heldMs: number): void {
    if (!this.#ready || !this.#logisticsOn || this.#build || this.#carry === 0) return;
    const pitch = Math.min(1.2, Math.max(-0.6, this.#pitch()));
    const sent = this.#cb.logisticsAction({ kind: 'throw', power: chargePower(heldMs), pitch, rotY: this.#controls.yaw }, parseThrowAck, (ack) => {
      if (!ack.ok) {
        if (isToastable(ack, false)) this.#cb.onToast(ack.error);
      } else if (ack.burst) this.#cb.onToast('Kiszakadt a zsák!');
    });
    if (sent && heldMs >= THROW_TAP_MS) this.audio.sfx('sfx_bag_throw');
  }

  /** E (D.7): jam with a broom → bag → crane console → office → kiosk. */
  #interact(): void {
    if (this.#build) return;
    const { x, z } = this.#body;
    const store = this.#logistics;
    const on = this.#logisticsOn;
    const office = this.#world.layout?.landmarks.office;
    const pathAt = (node: number, s: number, route: number, input: number): { x: number; y: number; z: number } | null => {
      const row = store.structures.get(node);
      return row ? pathPoint(row, s, route, input) : null;
    };
    const econ = this.#economy;
    const generator = this.#world.layout?.landmarks.generator;
    const rows = [...this.#vehicles.rows.values()];
    const jerry = this.#tools.personal.jerry;
    const choice = chooseInteraction({
      free: nearestFreeable(this.#robots.rows.values(), x, z),
      jam: on ? nearestJam(store, x, z) : null,
      broom: isBroom(this.#tools.tool),
      grease: econ ? nearestGreasePoint(store.structures.values(), x, z) : null,
      generatorD: econ && generator ? Math.hypot(generator.x - x, generator.z - z) : Infinity,
      bag: on && this.#carry === 0 ? nearestPickableBag(store, store.cargoS(this.#clock.now(performance.now())), pathAt, x, z, this.#world.groundAt(x, z)) : null,
      load: this.#carry !== 0 ? nearestBed(rows, x, z) : null,
      refuel: jerry !== 0 ? nearestFiller(rows, x, z) : null,
      enter: this.#carry === 0 && jerry === 0 ? nearestEnterable(rows, x, z) : null,
      can: jerry !== 0,
      craneD: on ? Math.hypot(CRANE.console.x - x, CRANE.console.z - z) : Infinity,
      officeD: this.#debrisOn && office ? Math.hypot(office.x - x, office.z - z) : Infinity,
      kiosk: this.shopAccess.kiosk
    });
    if (!choice) return;
    const toastRefusal = (ack: OkAck): void => {
      if (!ack.ok && isToastable(ack, false)) this.#cb.onToast(ack.error);
    };
    if (choice.kind === 'free') {
      const name = robotName(this.#robots.rows.get(choice.id) ?? { id: choice.id, type: 0 });
      this.#cb.robotFree(choice.id, (ack) => {
        if (!ack.ok) toastRefusal(ack);
        else this.#cb.onToast(freedToast(name));
      });
    } else if (choice.kind === 'clearJam') this.#cb.logisticsAction({ kind: 'clearJam', id: choice.id }, parseOkAck, toastRefusal);
    else if (choice.kind === 'pickup') this.#cb.logisticsAction({ kind: 'pickup', id: choice.id }, parseOkAck, toastRefusal);
    else if (choice.kind === 'grease') {
      this.#cb.logisticsAction({ kind: 'grease', id: choice.id, point: choice.point }, parseGreaseAck, (ack) => {
        if (!ack.ok) toastRefusal(ack);
        else this.#cb.onToast(ack.done ? 'Kenés kész – a gép újra rendesen jár.' : `Megzsírozva (${[0, 1, 2, 3].filter((i) => ((ack.mask >> i) & 1) === 1).length}/4)`);
      });
    } else if (choice.kind === 'generator') {
      const on = !(econ?.grid.genOn ?? false);
      this.#cb.logisticsAction({ kind: 'generator', on }, parseGeneratorAck, (ack) => {
        if (!ack.ok) toastRefusal(ack);
        else this.#cb.onToast(ack.on ? 'A generátor beindult.' : 'A generátor leállt.');
      });
    } else if (choice.kind === 'load') {
      this.#cb.vehicleAction({ kind: 'load', id: choice.id }, parseBedAck, (ack) => {
        if (!ack.ok) toastRefusal(ack);
        else this.#cb.onToast(`Zsák a platón – a platón ${formatKg(ack.bedKg)} kg`);
      });
    } else if (choice.kind === 'refuel') {
      const before = this.#vehicles.rows.get(choice.id)?.fuelL ?? 0;
      this.#cb.vehicleAction({ kind: 'refuel', id: choice.id }, parseRefuelAck, (ack) => {
        if (!ack.ok) return toastRefusal(ack);
        this.audio.sfx('sfx_fuel_pour');
        this.#cb.onToast(fuelToast(Math.max(0, ack.fuelL - before), JERRYCAN.cost));
      });
    } else if (choice.kind === 'enter') {
      const { id } = choice;
      const onEnter = (ack: EnterAck): void => {
        if (ack.ok) {
          this.#board(id, ack.seat, performance.now());
          return;
        }
        // the ignition lock refused the driver seat: take a free passenger seat instead (I.7)
        const row = this.#vehicles.rows.get(id);
        const fallback = ack.error === SWEEPERS_ERRORS.ignitionLocked && row ? nearestEnterable([row], this.#body.x, this.#body.z, () => true) : null;
        if (fallback) this.#cb.vehicleEnter(id, fallback.seat, onEnter);
        else toastRefusal(ack);
      };
      this.#cb.vehicleEnter(id, choice.seat, onEnter);
    } else this.#cb.onPanel(choice.kind);
  }

  /** Phase D keys; true when the action was taken. */
  #logisticsAction(action: InputAction): boolean {
    const build = this.#build;
    const now = performance.now();
    switch (action) {
      case 'tieBag':
        if (!this.#logisticsOn || this.#tie.active || this.#build) return true;
        if (this.#carry !== 0) this.#cb.onToast(SWEEPERS_ERRORS.handsFull);
        else {
          this.#tie.start(this.#body.x, this.#body.z, shownBagTier(this.#tools.personal.bags, this.#bagTier) ?? 0, now);
          this.audio.sfx('sfx_bag_tie');
        }
        return true;
      case 'toggleBuild':
        if (!build && buildLocked(this.#security, this.#selfId)) this.#cb.onToast(SWEEPERS_ERRORS.noBuildAccess); // nothing is sent (I.7)
        else if (this.#logisticsOn && this.#world.layout) this.#setBuild(build ? null : { type: 2, rot: 0, lvl: 0 });
        return true;
      case 'exitBuild':
        if (build) this.#setBuild(null);
        return true;
      case 'rotateBuild':
        if (build) build.rot = (build.rot + 1) % 4;
        return true;
      case 'buildLevelUp':
      case 'buildLevelDown':
        if (build) build.lvl = Math.min(2, Math.max(0, build.lvl + (action === 'buildLevelUp' ? 1 : -1)));
        return true;
      case 'paletteNext':
      case 'palettePrev':
        if (build) build.type = (build.type + (action === 'paletteNext' ? 1 : STRUCT_TYPES.length - 1)) % STRUCT_TYPES.length;
        return true;
      case 'primaryUse':
        if (build) this.#place();
        return build !== null;
      case 'secondaryUse':
        if (build) this.#demolish();
        return build !== null;
      default:
        return false;
    }
  }

  #setBuild(next: { type: number; rot: number; lvl: number } | null): void {
    const was = this.#build !== null;
    this.#build = next;
    if (next && !was) {
      this.#tie.cancel();
      this.input.gameplayEnabled = true;
      this.#controls.unlock(); // the cursor aims the ghost (D.7)
      this.#cb.onToast('Építő mód – R: forgatás, PgUp/PgDn: szint, jobb klikk: bontás');
    } else if (!next && was) {
      this.#ghost = null;
      this.#hover = null;
      this.#logi.setGhost(null, null);
      this.#euler.set(0, this.#controls.yaw, 0, 'YXZ');
      this.#controls.camera.quaternion.setFromEuler(this.#euler);
      this.input.gameplayEnabled = this.#controls.isLocked;
      this.#cb.onToast('Építő mód kikapcsolva');
      this.lock();
    }
    if (!next && this.#buildHud !== null) {
      this.#buildHud = null;
      this.#cb.onBuild(null);
    }
  }

  /** Overhead build camera (65): 45° down, 18 m from the player, facing the player's yaw. */
  #buildCamera(yaw: number): void {
    const cam = this.#controls.camera;
    this.#euler.set(BUILD_PITCH, yaw, 0, 'YXZ');
    cam.quaternion.setFromEuler(this.#euler);
    const k = BUILD_CAM_M * Math.SQRT1_2;
    cam.position.set(this.#body.x + Math.sin(yaw) * k, this.#body.y + k, this.#body.z + Math.cos(yaw) * k);
  }

  /** The ghost under the cursor: snapped, coloured by the client D.3 copy (the server decides). */
  #updateGhost(): void {
    const build = this.#build;
    const layout = this.#world.layout;
    if (!build || !layout) return;
    const cam = this.#controls.camera;
    const ptr = this.input.pointer;
    let hover = { x: this.#body.x - Math.sin(this.#controls.yaw) * 4, z: this.#body.z - Math.cos(this.#controls.yaw) * 4 };
    if (ptr) {
      this.#ray.setFromCamera(this.#rayNdc.set(ptr.x, ptr.y), cam);
      const { origin: o, direction: d } = this.#ray.ray;
      if (d.y < -1e-3) {
        const t = (this.#body.y - o.y) / d.y;
        hover = { x: o.x + d.x * t, z: o.z + d.z * t };
      }
    }
    this.#hover = hover;
    const store = this.#logistics;
    const lm = { ...landmarkOutPort(layout.landmarks.hopper, (x, z) => this.#world.groundAt(x, z)), lvl: 0, baseY: 0 };
    // the landmark out port is offered only while no in port sits on it
    const lmTaken = [...store.structures.values()].some((r) => inPorts(r).some((p) => Math.abs(p.x - lm.x) < 1e-3 && Math.abs(p.z - lm.z) < 1e-3));
    const free = [...freeOutPorts(store.structures.values(), store.links), ...(lmTaken ? [] : [lm])];
    const ghost = ghostAt(build.type, build.rot, build.lvl, hover, free);
    const check = checkPlacement({
      layout,
      ground: (x, z) => this.#world.groundAt(x, z),
      isLocked: (x, z) => this.#world.collision.isLocked(x, z),
      structures: store.structures.values(),
      groundBags: [...store.bags.values()].filter((b) => b.st === 0),
      players: [this.#body, ...this.#remotes.pins()],
      pose: this.#body,
      bp: this.#economy?.bp ?? 0
    }, ghost);
    this.#ghost = { type: ghost.type, x: ghost.x, z: ghost.z, rot: ghost.rot, lvl: ghost.lvl, check };
    const ground = this.#world.groundAt(ghost.x, ghost.z);
    this.#logi.setGhost({ type: ghost.type, x: ghost.x, z: ghost.z, rot: ghost.rot, y: check.ok ? check.baseY : ground, ok: check.ok }, { x: ghost.x, y: ground, z: ghost.z });
    const hud: SweepersBuildHud = { type: ghost.type, rot: ghost.rot, lvl: ghost.lvl, reason: refusalText(check, SWEEPERS_ERRORS) };
    const h = this.#buildHud;
    if (h && h.type === hud.type && h.rot === hud.rot && h.lvl === hud.lvl && h.reason === hud.reason) return;
    this.#buildHud = hud;
    this.#cb.onBuild(hud);
  }

  /** LMB in build mode: the server checks D.3 again and answers. */
  #place(): void {
    const g = this.#ghost;
    if (!g) return;
    const name = structName(g.type);
    this.#cb.placeStructure({ type: g.type, x: g.x, z: g.z, rot: g.rot, lvl: g.lvl }, (ack) => {
      if (ack.ok) {
        this.#cb.onToast(`Megépítve: ${name}`);
        this.audio.sfx('sfx_build_place', g);
      } else if (isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
  }

  /** RMB in build mode: deletes the hovered structure (a piece on top before its foundation). */
  #demolish(): void {
    const h = this.#hover;
    if (!h) return;
    const hit = [...this.#logistics.structures.values()]
      .filter((r) => {
        const f = footprint(r.type, r.x, r.z, r.rot);
        return h.x >= f.x0 && h.x <= f.x1 && h.z >= f.z0 && h.z <= f.z1;
      })
      .sort((a, b) => Number(a.type <= 1) - Number(b.type <= 1))[0];
    if (!hit) return;
    const name = structName(hit.type);
    this.#cb.deleteStructure(hit.id, (ack) => {
      if (ack.ok) {
        this.#cb.onToast(`Lebontva: ${name}`);
        this.audio.sfx('sfx_build_delete', hit);
      } else if (isToastable(ack, false)) this.#cb.onToast(ack.error);
    });
  }

  #emitPlayerHud(now: number, force: boolean): void {
    if (!force && now - this.#lastPlayerHud < PLAYER_HUD_INTERVAL_MS) return;
    this.#lastPlayerHud = now;
    const serverNow = this.#clock.now(now);
    const p = this.#tools.personal;
    const fx = { stench: (p.fx.stench ?? 0) > serverNow, beer: (p.fx.beer ?? 0) > serverNow, kofola: (p.fx.kofola ?? 0) > serverNow };
    const hud: SweepersPlayerHud = {
      personal: p,
      tool: this.#tools.tool,
      stamina: Math.round(this.#tools.stamina(now, this.#mode) * 10) / 10,
      fx,
      shop: this.shopAccess,
      debris: this.#debrisOn,
      carrying: this.#carry !== 0,
      bagTier: shownBagTier(p.bags, this.#bagTier),
      tie: Math.round(this.#tie.progress(now) * 20) / 20,
      sprinting: this.#mode === 'SPRINT' && this.#seat === null
    };
    const h = this.#playerHud;
    if (!force && h && h.personal === hud.personal && h.tool === hud.tool && h.stamina === hud.stamina && h.debris === hud.debris
      && h.carrying === hud.carrying && h.bagTier === hud.bagTier && h.tie === hud.tie && h.sprinting === hud.sprinting
      && h.fx.stench === fx.stench && h.fx.beer === fx.beer && h.fx.kofola === fx.kofola
      && h.shop.workbench === hud.shop.workbench && h.shop.kiosk === hud.shop.kiosk) return;
    this.#playerHud = hud;
    this.#cb.onPlayer(hud);
  }

  /** The animation state sent to the server: the tool's while it is in use, else the locomotion mode. */
  #sendState(now: number): PlayerAnimState {
    if (this.#seat) return 'IDLE'; // a passenger (the server sets the driver's state)
    if (this.#carry !== 0) return 'HOLDING_BAG';
    if (now - this.#lastUseAt >= USE_STATE_MS) return this.#mode;
    const tool = this.#tools.tool;
    if (tool === 4 || tool === 5) return 'OPERATING_VACUUM';
    return tool === HAND_TOOL ? this.#mode : 'SWEEPING_ARCS';
  }

  #radarTick(now: number, yaw: number): void {
    if (now - this.#lastRadar < RADAR_INTERVAL_MS) return;
    this.#lastRadar = now;
    const wb = this.#world.layout?.landmarks.weighbridge;
    this.#cb.onRadar({
      x: this.#body.x,
      z: this.#body.z,
      yaw,
      selfColor: this.#selfColor,
      players: this.#remotes.pins(),
      hexes: this.#world.hexes,
      unlocked: this.#world.unlocked,
      weighbridge: wb ? { x: wb.x, z: wb.z } : null
    });
  }

  #footsteps(distance: number): void {
    if (!this.#body.grounded || this.#mode === 'IDLE') {
      this.#stepDistance = 0;
      return;
    }
    this.#stepDistance += distance;
    const stride = STEP_LENGTH[this.#mode];
    if (this.#stepDistance >= stride) {
      this.#stepDistance -= stride;
      this.audio.footstep(this.#stepSurface(), this.#mode === 'SPRINT');
    }
  }

  /** The ground under the player (135): structure / deck → mud / wet → debris / bag → asphalt. */
  #stepSurface(): 'asphalt' | 'metal' | 'mud' | 'plastic' {
    const { x, z } = this.#body;
    const c = this.#world.collision;
    const onStructure = [...this.#logistics.structures.values()].some((r) => {
      const f = footprint(r.type, r.x, r.z, r.rot);
      return x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1;
    });
    const cell = this.#debris.store.cellAt(x, z);
    const kg = cell ? cellKg(cell.byte, this.#world.hexAt(x, z)?.district ?? null) / (CELL_M * CELL_M) : 0;
    let bagM = Infinity;
    for (const b of this.#logistics.bags.values()) if (b.st === 0) bagM = Math.min(bagM, Math.hypot(b.x - x, b.z - z));
    const drizzle = this.#weather.kind === 'drizzle';
    return stepSurface({
      metal: onStructure || c.support(x, z) > c.terrain(x, z) + RAISED_DECK_M,
      surface: c.surfaceAt(x, z),
      drizzle,
      road: drizzle && onRoad(this.#world.layout?.roads ?? [], x, z),
      debrisKgM2: kg,
      bagM: bagM <= BAG_STEP_M ? bagM : Infinity
    });
  }

  #maybeSend(now: number, rotY: number): void {
    if (!this.#cb.canSend()) {
      // offline the server keeps its old pose and the next init_state re-anchors: no stale path check
      this.#world.collision.setPathOrigin(NaN, NaN);
      return;
    }
    if (this.#seat?.seat === 0 && this.#drive) {
      this.#sendDrive(now, this.#drive);
      return;
    }
    if (!this.#limiter.ready(now)) return;
    const { x, y, z } = this.#body;
    const last = this.#lastSent;
    const state = this.#sendState(now);
    const changed = Math.abs(x - last.x) > 0.005 || Math.abs(y - last.y) > 0.005 || Math.abs(z - last.z) > 0.005
      || Math.abs(rotY - last.rotY) > 0.002 || state !== last.state;
    if (!changed && now - last.at < KEEPALIVE_MS) return;
    const seq = this.#prediction.record(this.#body);
    this.#lastSent = { x, y, z, rotY, state, at: now };
    this.#world.collision.setPathOrigin(x, z);
    this.#cb.sendInput({ seq, x, y, z, rotY, state });
  }

  #updateHud(force: boolean): void {
    const hex = this.#world.hexAt(this.#body.x, this.#body.z);
    const district = hex?.district ?? null;
    const cleanliness = hex ? Math.round(hex.cleanliness * 10) / 10 : null;
    const clockNow = extrapolateClock(this.#clockState, this.#clock.now(performance.now()));
    const clock = clockLabel(this.#clockState, clockNow);
    const night = clockNow.timeMs >= this.#clockState.daylightMs;
    // outside the grid the lock follows the sector of the outskirts hex (as the movement rules)
    const districtLocked = district === null ? this.#world.collision.isLocked(this.#body.x, this.#body.z) : !this.#world.unlocked.has(district);
    const h = this.#hud;
    const economy = this.#economyHud();
    const he = h.economy;
    const econSame = economy === null ? he === null
      : he !== null && he.bp === economy.bp && he.grid === economy.grid && he.lme === economy.lme && he.inspector === economy.inspector
        && he.scale === economy.scale && he.prompt === economy.prompt && he.unlocked.length === economy.unlocked.length;
    if (!force && econSame && district === h.district && cleanliness === h.cleanliness && clock === h.clock && clockNow.day === h.day && districtLocked === h.districtLocked) return;
    this.#hud = { ...h, district, cleanliness, clock, day: clockNow.day, night, weather: this.#weather.kind, districtLocked, economy };
    this.#cb.onHud(this.#hud);
  }

  #economyHud(): SweepersEconomyHud | null {
    const e = this.#economy;
    if (!e) return null;
    const prompt = this.#greaseNear ? 'Zsírzás (E)' : this.#scaleRing !== null && this.#scaleRing < 1 ? SCALE_PROMPT : null;
    return {
      bp: e.bp,
      grid: e.grid,
      lme: e.lme,
      copper: copperChip(e.lme),
      inspector: inspectorChip(e.insp, this.#clock.now(performance.now()), this.#world.unlocked),
      scale: this.#scaleRing,
      prompt,
      unlocked: [...this.#world.unlocked].sort((a, b) => a - b)
    };
  }

  #debugTick(now: number): void {
    this.#frames += 1;
    const elapsed = now - this.#lastDebug;
    if (elapsed < DEBUG_INTERVAL_MS) return;
    this.#fps = Math.round((this.#frames * 1000) / elapsed);
    this.#frames = 0;
    this.#lastDebug = now;
    const info = this.#renderer.renderer.info;
    const plan = this.#world.plan;
    const players = this.#remotes.count;
    const budget = plan ? drawBudget(plan, players * FIGURE_DRAW_CALLS + PHASE_C_DRAW_CALLS + PHASE_D_DRAW_CALLS + PHASE_E_DRAW_CALLS + PHASE_F_DRAW_CALLS + PHASE_G_DRAW_CALLS + PHASE_I_DRAW_CALLS + (sessionQuality().postFx ? POSTFX_DRAW_CALLS : 0), players * FIGURE_SHADOW_CASTERS) : null;
    const lod = this.#world.lodStats;
    this.#cb.onDebug({
      fps: this.#fps,
      drawCalls: this.#renderer.drawCalls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      plannedDrawCalls: budget?.total ?? null,
      lod: lod ? { ...lod } : null,
      debris: this.#debris.renderer.stats.rendered,
      conveyors: this.#logi.stats.conveyors,
      vehicles: this.#vehicles.rows.size,
      robots: this.#robots.rows.size,
      grid: this.#economy ? { st: this.#economy.grid.st, kW: this.#economy.grid.demandW / 1000 } : null,
      rttMs: this.#rttMs,
      audio: { live: this.audio.liveVoices, cap: MAX_VOICES },
      x: this.#body.x,
      y: this.#body.y,
      z: this.#body.z
    });
  }
}
