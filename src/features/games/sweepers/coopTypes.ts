// MiskolcSweepers Phase I protokoll (I.1–I.5): szobagazda és jogosultságok, kerület-ünnep, eladott kg.
// Minden bejövő payload `unknown`; a hibás mező a saját alapértékére esik vissza.
import { isRecord, isString } from '../../../shared/lib/guards';
import type { Refusal } from './debrisTypes';

const isInt = (value: unknown): value is number => Number.isInteger(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const intIn = (value: unknown, lo: number, hi: number): value is number => isInt(value) && value >= lo && value <= hi;
const MAX_OWNERS = 64;
const MAX_NAME = 80;

/** I.1 rules the client shows (the server decides). */
export const COOP = {
  roomCap: 8,
  /** District cleared at mean hex c10 ≥ 950 (95 %). */
  clearC10: 950,
  /** Bonus (Ft, team account) per district 0..5. */
  bonus: [60_000, 150_000, 120_000, 200_000, 120_000, 180_000],
  /** Hunger / thirst permille. */
  statMax: 1000
} as const;

/** `SecurityPayload` (I.3); `owners`: vehicle id → owner name. */
export interface RoomSecurity {
  /** Host's short id, 0: host offline or none. */
  readonly hostId: number;
  readonly hostName: string | null;
  readonly guestBuild: boolean;
  readonly ignitionLock: boolean;
  readonly protectBelts: boolean;
  readonly guestRobots: boolean;
  readonly owners: ReadonlyMap<number, string>;
}

/** I.1 security defaults (open, = the behaviour before I); also a pre-I server. */
export const DEFAULT_SECURITY: RoomSecurity = {
  hostId: 0,
  hostName: null,
  guestBuild: true,
  ignitionLock: false,
  protectBelts: false,
  guestRobots: true,
  owners: new Map()
};

export const SECURITY_TOGGLES = ['guestBuild', 'ignitionLock', 'protectBelts', 'guestRobots'] as const;
export type SecurityToggle = (typeof SECURITY_TOGGLES)[number];

/** Szoba labels and the change toast (I.8). */
export const TOGGLE_LABELS: Readonly<Record<SecurityToggle, string>> = {
  guestBuild: 'Vendégek építhetnek és bonthatnak',
  ignitionLock: 'Gyújtászár – csak a tulajdonos vezethet',
  protectBelts: 'Szalagvédelem – csak az építő bonthat',
  guestRobots: 'Vendégek irányíthatják a robotokat'
};

const name = (value: unknown): string | null => (isString(value) && value.length > 0 ? value.slice(0, MAX_NAME) : null);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

/** `init_state.security` / `miskolc:security_update`; null when it is not a record. Fields fall back one by one. */
export function parseSecurity(value: unknown): RoomSecurity | null {
  if (!isRecord(value)) return null;
  const d = DEFAULT_SECURITY;
  const owners = new Map<number, string>();
  if (Array.isArray(value.owners)) {
    for (const entry of value.owners.slice(0, MAX_OWNERS)) {
      if (!Array.isArray(entry)) continue;
      const [id, owner]: unknown[] = entry;
      const n = name(owner);
      if (intIn(id, 1, 255) && n !== null) owners.set(id, n);
    }
  }
  return {
    hostId: intIn(value.hostId, 0, 65535) ? value.hostId : 0,
    hostName: name(value.hostName),
    guestBuild: bool(value.guestBuild, d.guestBuild),
    ignitionLock: bool(value.ignitionLock, d.ignitionLock),
    protectBelts: bool(value.protectBelts, d.protectBelts),
    guestRobots: bool(value.guestRobots, d.guestRobots),
    owners
  };
}

/** `cleared` bits (bit d = district d celebrated); bad → 0. */
export const parseCleared = (value: unknown): number => (intIn(value, 0, 63) ? value : 0);

/** `miskolc:district_cleared` (I.5). */
export interface DistrictCleared {
  readonly district: number;
  readonly bonus: number;
  readonly teamFunds: number;
  readonly lifetimeEarned: number;
  readonly cleared: number;
}

export function parseDistrictCleared(value: unknown): DistrictCleared | null {
  if (!isRecord(value)) return null;
  const { district, bonus, teamFunds, lifetimeEarned, cleared } = value;
  if (!intIn(district, 0, 5) || !intIn(bonus, 0, 1e9) || !isFiniteNumber(teamFunds) || !isFiniteNumber(lifetimeEarned) || !intIn(cleared, 0, 63)) return null;
  return { district, bonus, teamFunds, lifetimeEarned: Math.max(0, lifetimeEarned), cleared };
}

/** `sold` = [dustKg, seedKg, cans, ironKg, copperKg] (I.3), team-wide; null when absent or malformed. */
export type SoldKg = readonly [number, number, number, number, number];

export function parseSold(value: unknown): SoldKg | null {
  if (!Array.isArray(value) || value.length < 5) return null;
  const v = value.slice(0, 5);
  if (!v.every((n) => isFiniteNumber(n) && n >= 0)) return null;
  const [a = 0, b = 0, c = 0, d = 0, e = 0] = v.filter(isFiniteNumber);
  return [a, b, c, d, e];
}

/** `miskolc:room_security` without the channel (I.4): at least one field. */
export interface RoomSecurityPayload {
  readonly guestBuild?: boolean;
  readonly ignitionLock?: boolean;
  readonly protectBelts?: boolean;
  readonly guestRobots?: boolean;
  readonly transfer?: number;
}

export type RoomSecurityAck = { readonly ok: true; readonly security: RoomSecurity } | Refusal;

const UNKNOWN_REFUSAL = 'A szerver elutasította a műveletet.';
const MALFORMED: Refusal = { ok: false, error: UNKNOWN_REFUSAL, code: null };

export function parseRoomSecurityAck(value: unknown): RoomSecurityAck {
  if (!isRecord(value) || typeof value.ok !== 'boolean') return MALFORMED;
  if (!value.ok) return { ok: false, error: isString(value.error) ? value.error : UNKNOWN_REFUSAL, code: isString(value.code) ? value.code : null };
  const security = parseSecurity(value.security);
  return security ? { ok: true, security } : MALFORMED;
}

/** The viewer is the host (only a connected host has a short id on the wire). */
export const isHost = (s: RoomSecurity, selfId: number | null): boolean => selfId !== null && s.hostId !== 0 && s.hostId === selfId;

/** Client gating (I.7); the server stays authoritative. A guest is everyone but the connected host. */
export const buildLocked = (s: RoomSecurity, selfId: number | null): boolean => !s.guestBuild && !isHost(s, selfId);
export const robotsLocked = (s: RoomSecurity, selfId: number | null): boolean => !s.guestRobots && !isHost(s, selfId);
/** The driver seat of `vehicleId` is closed to the viewer: ignition lock on, not the host, not the owner (owners travel by name). */
export const driverLocked = (s: RoomSecurity, vehicleId: number, selfId: number | null, selfName: string | null): boolean =>
  s.ignitionLock && !isHost(s, selfId) && (selfName === null || s.owners.get(vehicleId) !== selfName);
