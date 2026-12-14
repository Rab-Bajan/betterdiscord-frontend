// The Phase I guards against the real backend output (a byte-identical copy of
// .omc/handoffs/sweepers-i-fixture.json; regenerate there with scripts/buildSweepersCoopFixture.mjs).
import { describe, it, expect } from 'vitest';
import rawText from '../../../../fixtures/sweepers-i-fixture.json?raw';
import { isRecord } from '../../../../../src/shared/lib/guards';
import {
  COOP,
  DEFAULT_SECURITY,
  SECURITY_TOGGLES,
  buildLocked,
  driverLocked,
  parseCleared,
  parseDistrictCleared,
  parseRoomSecurityAck,
  parseSecurity,
  robotsLocked
} from '../../../../../src/features/games/sweepers/coopTypes';
import { SWEEPERS_ERRORS } from '../../../../../src/features/games/sweepers/errors';
import { parsePersonalState } from '../../../../../src/features/games/sweepers/debrisTypes';
import { parseFleetStatsAck, parseRobotAck } from '../../../../../src/features/games/sweepers/robotTypes';
import { parseEnterAck } from '../../../../../src/features/games/sweepers/vehicleTypes';
import { parseOkAck, parsePlaceAck } from '../../../../../src/features/games/sweepers/logisticsTypes';
import { parseJoinAck } from '../../../../../src/features/games/sweepers/types';
import { SweepersNet, type SweepersNetHandlers } from '../../../../../src/features/games/sweepers/lib/net/SweepersNet';
import type { SocketLike, SocketListener } from '../../../../../src/shared/services/socket/SocketLike';

const RAW: unknown = JSON.parse(rawText);
const rec = (value: unknown, name: string): Readonly<Record<string, unknown>> => {
  if (!isRecord(value)) throw new Error(`fixture has no ${name}`);
  return value;
};
const root = rec(RAW, 'root');
const constants = rec(root.constants, 'constants');
const updates = rec(root.securityUpdate, 'securityUpdate');
const refusals = rec(root.refusals, 'refusals');
const acks = rec(root.acks, 'acks');
const security = (v: unknown) => {
  const s = parseSecurity(v);
  if (!s) throw new Error('security did not parse');
  return s;
};

describe('Phase I backend fixture: constants and texts (I.1 / I.8)', () => {
  it('cap, clear threshold, bonus table, needs max and the security defaults equal the client tables', () => {
    expect(constants.maxPlayers).toBe(COOP.roomCap);
    expect(constants.clearedC10).toBe(COOP.clearC10);
    expect(constants.districtBonusFt).toEqual(COOP.bonus);
    expect(rec(constants.needs, 'needs').max).toBe(COOP.statMax);
    const d = rec(constants.securityDefaults, 'securityDefaults');
    for (const key of SECURITY_TOGGLES) expect(d[key], key).toBe(DEFAULT_SECURITY[key]);
    expect(constants.securityToggles).toEqual(SECURITY_TOGGLES);
  });
  it('the 8 refusal texts equal SWEEPERS_ERRORS', () => {
    const errors = rec(constants.errors, 'errors');
    expect(Object.keys(errors)).toHaveLength(8);
    for (const [key, text] of Object.entries(errors)) expect(SWEEPERS_ERRORS[key as keyof typeof SWEEPERS_ERRORS], key).toBe(text);
  });
  it('the client listens to / emits the three event names', () => {
    const events = rec(constants.events, 'events');
    const on: string[] = [];
    const emitted: string[] = [];
    const socket: SocketLike = {
      on: (event: string, _l: SocketListener) => void on.push(event),
      off: () => undefined,
      emit: (event: string) => void emitted.push(event)
    };
    const noop = () => undefined;
    const handlers = new Proxy({}, { get: () => noop }) as SweepersNetHandlers;
    const net = new SweepersNet(socket, 'c', handlers);
    net.start();
    expect(on).toContain(events.securityUpdate);
    expect(on).toContain(events.districtCleared);
    // sending needs an init_state; the gate itself is covered in net.test
    expect(net.roomSecurity({ guestBuild: false }, noop)).toBe(false);
    expect(emitted).not.toContain(events.roomSecurity);
  });
});

describe('Phase I backend fixture: payloads (I.3 / I.5)', () => {
  it('init_state.security, cleared and personal food / drink parse with nothing changed', () => {
    const init = rec(root.initState, 'initState');
    const s = security(init.security);
    expect(s).toMatchObject({ hostId: 1, hostName: 'Gazda' });
    for (const key of SECURITY_TOGGLES) expect(s[key]).toBe(DEFAULT_SECURITY[key]);
    expect(parseCleared(init.cleared)).toBe(0);
    const personal = rec(init.personal, 'personal');
    expect(parsePersonalState({ cash: 0, ...personal })).toMatchObject({ food: 420, drink: 0 });
  });
  it('every security_update sample parses field by field (host online / offline / none / owners)', () => {
    for (const [name, raw] of Object.entries(updates)) {
      const r = rec(raw, name);
      const s = security(raw);
      expect(s.hostId, name).toBe(r.hostId);
      expect(s.hostName, name).toBe(r.hostName);
      for (const key of SECURITY_TOGGLES) expect(s[key], `${name}.${key}`).toBe(r[key]);
      expect([...s.owners], name).toEqual(Array.isArray(r.owners) ? r.owners : []);
    }
    expect(security(updates.none)).toEqual(DEFAULT_SECURITY);
  });
  it('client gating on the samples: an offline host leaves nobody host; owners unlock their own driver seat', () => {
    const offline = security(updates.hostOffline);
    expect(robotsLocked(offline, 1)).toBe(true);
    expect(buildLocked(offline, 1)).toBe(false);
    expect(driverLocked(offline, 1, 2, 'Gazda')).toBe(false);
    expect(driverLocked(offline, 1, 2, 'Vendég')).toBe(true);
    const online = security(updates.hostOnline);
    expect(driverLocked({ ...online, ignitionLock: true }, 1, 1, 'Gazda')).toBe(false); // the host drives anything
  });
  it('district_cleared parses', () => {
    expect(parseDistrictCleared(root.districtCleared)).toEqual({ district: 0, bonus: 60_000, teamFunds: 9_775_000, lifetimeEarned: 60_000, cleared: 1 });
    expect(parseDistrictCleared({ district: 6, bonus: 1, teamFunds: 0, lifetimeEarned: 0, cleared: 0 })).toBeNull();
  });
  it('room_security acks carry the new SecurityPayload; fleet_stats carries sold', () => {
    for (const [name, raw] of Object.entries(rec(acks.room_security, 'room_security'))) {
      const ack = parseRoomSecurityAck(raw);
      expect(ack.ok, name).toBe(true);
      if (ack.ok) expect(ack.security).toEqual(security(rec(raw, name).security));
    }
    const stats = parseFleetStatsAck(acks.fleet_stats);
    expect(stats).toEqual({ ok: true, days: [], sold: [12.34, 5.6, 17, 8.9, 2.15] });
    expect(parseEnterAck(rec(acks.vehicle_enter, 'vehicle_enter').passengerSeat)).toMatchObject({ ok: true, seat: 1 });
  });
  it('every refusal parses with its server text', () => {
    const parsers: Readonly<Record<string, (v: unknown) => { ok: boolean }>> = {
      room_security: parseRoomSecurityAck,
      place_structure: parsePlaceAck,
      delete_structure: parseOkAck,
      vehicle_enter: parseEnterAck,
      robot_command: parseRobotAck
    };
    let n = 0;
    for (const [event, samples] of Object.entries(refusals)) {
      for (const [name, raw] of Object.entries(rec(samples, event))) {
        const r = rec(raw, name);
        if (event === 'join_room') {
          expect(parseJoinAck(raw)).toEqual({ ok: false, error: SWEEPERS_ERRORS.roomFull, code: r.code });
        } else {
          const parse = parsers[event];
          expect(parse, event).toBeDefined();
          expect(parse?.(raw)).toEqual({ ok: false, error: r.error, code: r.code });
        }
        n += 1;
      }
    }
    expect(n).toBe(11);
  });
});
