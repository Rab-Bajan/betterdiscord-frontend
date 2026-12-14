import React, { useState } from 'react';
import { X } from 'lucide-react';
import { SWEEPERS_THEME as T, formatFt } from '../theme';
import {
  FUEL_COST,
  FUEL_TANK_ML,
  GLOVES_COST,
  HARD_LEVELS,
  PACK_LEVELS,
  REFRESHMENTS,
  TOOLS,
  WIDTH_LEVELS,
  ownsTool,
  repairCost
} from '../lib/tools/catalog';
import type { BuyUpgradePayload } from '../lib/net/SweepersNet';
import { BAG_TIERS, STOCK_TIERS, STRUCT_TYPES, T_STRIPPER } from '../lib/logistics/tables';
import { BLUEPRINT_COST, DIESEL_CAN, GREASE_GUN_COST, LICENSE_COST, POWER } from '../lib/economy/tables';
import { DISTRICT_NAMES } from '../types';
import { FUEL_NAMES, JERRYCAN, VEHICLE_TYPES } from '../lib/vehicles/tables';
import type { PersonalState } from '../debrisTypes';
import { ROBOT_TYPES, ROBOT_UPGRADES } from '../lib/robots/tables';

/** One row of the shop: what it sells, its price, and why it cannot be bought (null: it can). */
export interface ShopOffer {
  readonly key: string;
  readonly section: 'workbench' | 'bags' | 'kiosk' | 'team';
  readonly name: string;
  readonly detail: string;
  readonly price: number | null;
  readonly blocked: string | null;
  readonly buy: BuyUpgradePayload | null;
  /** "Megvetted: …" / "Megjavítva: …" */
  readonly toastName: string;
  readonly repair: boolean;
  /** A full toast text instead of `Megvetted: {toastName}` (E.8 blueprint). */
  readonly toast?: string;
  /** Csapatkassza group (146), team offers only. */
  readonly group?: TeamGroup;
}

/** Csapatkassza groups in display order (146). */
export const TEAM_GROUPS = ['Fogyóeszközök', 'Gépek tervrajzai', 'Járműkulcsok', 'Robotok', 'Kerületi engedélyek'] as const;
export type TeamGroup = (typeof TEAM_GROUPS)[number];

/** What the team tab needs (E.1 shop, paid from the team funds). */
export interface TeamShop {
  readonly funds: number;
  readonly bp: number;
  readonly dieselL: number;
  readonly unlocked: readonly number[];
  /** Phase F: vehicle types the room owns, the jerry can in hand (0 none). */
  readonly vehicles?: readonly number[];
  readonly jerry?: number;
  /** Phase G: robots per type, docks without a robot, the room's upgrade bits. */
  readonly robots?: { readonly counts: readonly number[]; readonly freeDocks: number; readonly upg: number };
  /** Phase I: vehicle type → owner name (the ignition key, 146). */
  readonly owners?: ReadonlyMap<number, string>;
}

/** Blueprints, diesel and district licences (85), as far as the client can tell. */
export function teamOffers(t: TeamShop): ShopOffer[] {
  const afford = (price: number): string | null => (t.funds >= price ? null : 'Nincs elég pénz a csapatkasszában');
  const out: ShopOffer[] = BLUEPRINT_COST.map((price, tier) => {
    const name = STRUCT_TYPES[T_STRIPPER + tier]?.name ?? '';
    const owned = ((t.bp >> tier) & 1) === 1;
    return {
      key: `blueprint.${tier}`, section: 'team', name: `Tervrajz: ${name}`, detail: owned ? 'Megépíthető' : 'Egyszer kell megvenni a csapatnak',
      price: owned ? null : price, blocked: owned ? 'Megvan' : afford(price), buy: owned ? null : { item: 'blueprint', tier },
      toastName: name, repair: false, toast: `Megvetted a tervrajzot: ${name}`, group: 'Gépek tervrajzai'
    };
  });
  const full = t.dieselL >= DIESEL_CAN.fullL;
  out.push({
    key: 'diesel', section: 'team', name: `Gázolajkanna ${DIESEL_CAN.litres} L`, detail: `Tartály: ${Math.round(t.dieselL)} / ${POWER.tankL} L`,
    price: full ? null : DIESEL_CAN.cost, blocked: full ? 'Tele' : afford(DIESEL_CAN.cost), buy: full ? null : { item: 'diesel' }, toastName: 'Gázolajkanna', repair: false, group: 'Fogyóeszközök'
  });
  for (let d = 1; d < LICENSE_COST.length; d++) {
    const open = t.unlocked.includes(d);
    const price = LICENSE_COST[d] ?? 0;
    out.push({
      key: `license.${d}`, section: 'team', name: `Kerületi engedély: ${DISTRICT_NAMES[d] ?? ''}`, detail: open ? 'Nyitva' : 'Azonnal megnyitja a kerületet',
      price: open ? null : price, blocked: open ? 'Nyitva' : afford(price), buy: open ? null : { item: 'license', tier: d }, toastName: `Kerületi engedély: ${DISTRICT_NAMES[d] ?? ''}`, repair: false, group: 'Kerületi engedélyek'
    });
  }
  // Phase F (F.1): vehicles once per room, spawned at their slot; jerry cans with free hands
  if (t.vehicles) {
    const owned = t.vehicles;
    VEHICLE_TYPES.forEach((v, type) => {
      const have = owned.includes(type);
      const owner = t.owners?.get(type);
      out.push({
        key: `vehicle.${type}`, section: 'team', name: v.name,
        detail: `${v.capKg} kg · ${v.topKmh} km/h${v.fuel === null ? ' · kézi' : ` · ${FUEL_NAMES[v.fuel] ?? ''}`}${have && owner ? ` · Tulajdonos: ${owner}` : ''}`,
        price: have ? null : v.cost, blocked: have ? 'Megvan' : afford(v.cost), buy: have ? null : { item: 'vehicle', tier: type }, toastName: v.name, repair: false, group: 'Járműkulcsok'
      });
    });
    FUEL_NAMES.forEach((fuel, tier) => {
      const held = (t.jerry ?? 0) !== 0;
      out.push({
        key: `jerrycan.${tier}`, section: 'team', name: `${JERRYCAN.name} (${fuel})`, detail: 'Kézben viszed a jármű tanksapkájához (E)',
        price: JERRYCAN.cost, blocked: held ? 'Tele a kezed' : afford(JERRYCAN.cost), buy: { item: 'jerrycan', tier }, toastName: `${JERRYCAN.name} (${fuel})`, repair: false, group: 'Fogyóeszközök'
      });
    });
  }
  // Phase G (G.1): robots spawn on the lowest free dock; upgrades are room-wide, once each
  if (t.robots) {
    const { counts, freeDocks, upg } = t.robots;
    ROBOT_TYPES.forEach((r, type) => {
      const full = (counts[type] ?? 0) >= r.cap;
      out.push({
        key: `robot.${type}`, section: 'team', name: r.name, detail: `${counts[type] ?? 0} / ${r.cap} a szobában · ${r.binKg} kg tartály`,
        price: r.cost, blocked: full ? 'Megtelt' : freeDocks === 0 ? 'Nincs szabad dokkoló' : afford(r.cost), buy: { item: 'robot', tier: type }, toastName: r.name, repair: false, group: 'Robotok'
      });
    });
    ROBOT_UPGRADES.forEach((u, tier) => {
      const owned = ((upg >> tier) & 1) === 1;
      out.push({
        key: `robotUpg.${tier}`, section: 'team', name: u.name, detail: u.rule,
        price: owned ? null : u.cost, blocked: owned ? 'Megvan' : afford(u.cost), buy: owned ? null : { item: 'robotUpg', tier }, toastName: u.name, repair: false, group: 'Robotok'
      });
    });
  }
  return out;
}

const nextLevel = <T,>(levels: readonly T[], current: number): T | null => levels[current + 1] ?? null;

/** Every offer for this player (C.4 buy rules, as far as the client can tell); `economy` adds the grease gun (E). */
export function shopOffers(p: PersonalState, economy = false): ShopOffer[] {
  const out: ShopOffer[] = [];
  const afford = (price: number): string | null => (p.cash >= price ? null : 'Nincs elég pénzed');
  for (const tool of TOOLS) {
    if (tool.cost === 0) continue;
    const owned = ownsTool(p.owned, tool.id);
    out.push({
      key: `tool.${tool.id}`,
      section: 'workbench',
      name: tool.name,
      detail: tool.bufKg ? `${tool.bufKg} kg tartály · ${tool.reach} m` : `${tool.reach} m`,
      price: owned ? null : tool.cost,
      blocked: owned ? 'Megvan' : afford(tool.cost),
      buy: owned ? null : { item: 'tool', tier: tool.id },
      toastName: tool.name,
      repair: false
    });
  }
  const leveled = (key: 'width' | 'pack' | 'hard', name: string, levels: readonly { readonly cost: number }[], current: number, detail: (lvl: number) => string): void => {
    const next = nextLevel(levels, current);
    out.push({
      key,
      section: 'workbench',
      name: `${name} (${current}/${levels.length - 1})`,
      detail: next ? detail(current + 1) : 'Legmagasabb szint',
      price: next ? next.cost : null,
      blocked: next ? afford(next.cost) : 'Legmagasabb szint',
      buy: next ? { item: key, level: current + 1 } : null,
      toastName: `${name} ${current + 1}. szint`,
      repair: false
    });
  };
  leveled('width', 'Seprűfej-szélesítés', WIDTH_LEVELS, p.widthLvl, (l) => `+${Math.round((WIDTH_LEVELS[l]?.bonus ?? 0) * 100)} % szélesség`);
  leveled('pack', 'Hátizsák', PACK_LEVELS, p.backpackTier, (l) => `${PACK_LEVELS[l]?.name ?? ''}: ${PACK_LEVELS[l]?.kg ?? 0} kg / ${PACK_LEVELS[l]?.l ?? 0} L`);
  leveled('hard', 'Sörtekeménység', HARD_LEVELS, p.hardLvl, (l) => `×${HARD_LEVELS[l]?.eff ?? 1} nehéz salakon, ×${HARD_LEVELS[l]?.wear ?? 1} kopás`);
  out.push({
    key: 'gloves',
    section: 'workbench',
    name: 'Munkáskesztyű',
    detail: 'Bűzös káposztánál sem lassulsz',
    price: p.gloves ? null : GLOVES_COST,
    blocked: p.gloves ? 'Megvan' : afford(GLOVES_COST),
    buy: p.gloves ? null : { item: 'gloves' },
    toastName: 'Munkáskesztyű',
    repair: false
  });
  if (economy) {
    out.push({
      key: 'grease', section: 'workbench', name: 'Zsírzóprés', detail: 'A füstölő gépek 4 kenési pontjához',
      price: p.greaseGun ? null : GREASE_GUN_COST, blocked: p.greaseGun ? 'Megvan' : afford(GREASE_GUN_COST),
      buy: p.greaseGun ? null : { item: 'grease' }, toastName: 'Zsírzóprés', repair: false
    });
  }
  for (const tier of [1, 2, 3]) {
    const spec = TOOLS[tier];
    if (!spec || !ownsTool(p.owned, tier)) continue;
    const dur = p.dur[tier - 1] ?? 1000;
    out.push({
      key: `repair.${tier}`,
      section: 'workbench',
      name: `Javítás: ${spec.name}`,
      detail: `Szigetelőszalag és drót · ${Math.round(dur / 10)} %`,
      price: dur >= 1000 ? null : repairCost(tier),
      blocked: dur >= 1000 ? 'Ép' : afford(repairCost(tier)),
      buy: dur >= 1000 ? null : { item: 'repair', tier },
      toastName: spec.name,
      repair: true
    });
  }
  if (ownsTool(p.owned, 4)) {
    const full = p.fuelMl >= FUEL_TANK_ML;
    out.push({
      key: 'fuel',
      section: 'workbench',
      name: 'Keverékbenzin',
      detail: `Tank: ${Math.round(p.fuelMl)} / ${FUEL_TANK_ML} ml`,
      price: full ? null : FUEL_COST,
      blocked: full ? 'Tele' : afford(FUEL_COST),
      buy: full ? null : { item: 'fuel' },
      toastName: 'Keverékbenzin',
      repair: false
    });
  }
  // Zsákok (D.4): tier × qty 1/5/10 at the workbench, within the stock cap
  BAG_TIERS.slice(0, STOCK_TIERS).forEach((bag, tier) => {
    for (const qty of [1, 5, 10] as const) {
      const price = bag.cost * qty;
      const full = (p.bags[tier] ?? 0) + qty > bag.cap;
      out.push({
        key: `bag.${tier}.${qty}`,
        section: 'bags',
        name: bag.name,
        detail: `${bag.kg} kg / ${bag.l} L · raktáron ${p.bags[tier] ?? 0} / ${bag.cap}`,
        price,
        blocked: full ? 'Nem fér több' : afford(price),
        buy: { item: 'bag', tier, qty },
        toastName: `${bag.name} ×${qty}`,
        repair: false
      });
    }
  });
  for (const r of REFRESHMENTS) {
    out.push({ key: r.item, section: 'kiosk', name: r.name, detail: r.effect, price: r.cost, blocked: afford(r.cost), buy: { item: r.item }, toastName: r.name, repair: false });
  }
  return out;
}

interface ShopPanelProps {
  personal: PersonalState;
  access: { readonly workbench: boolean; readonly kiosk: boolean };
  onBuy: (offer: ShopOffer) => void;
  onClose: () => void;
  /** The office's "Logisztika" tab (D.7). */
  logistics?: React.ReactNode;
  /** The `Csapatkassza` tab (E.7), at the workbench with the economy. */
  team?: TeamShop;
  /** The `Flotta` tab (G.7, 120). */
  fleet?: React.ReactNode;
}

type ShopTab = 'shop' | 'team' | 'logistics' | 'fleet';

/** "Béla Bá MÉH Telep" (E at the office) and "Büfé" (E at a kiosk or the office), C.7 "Shop". */
export default function ShopPanel({ personal, access, onBuy, onClose, logistics, team, fleet }: ShopPanelProps) {
  const [tab, setTab] = useState<ShopTab>('shop');
  const offers = shopOffers(personal, team !== undefined);
  const teamTab = team !== undefined && access.workbench ? team : undefined;
  const tabs: ReadonlyArray<readonly [ShopTab, string]> = [['shop', 'MÉH műhely'], ...(teamTab ? [['team', 'Csapatkassza'] as const] : []), ...(logistics !== undefined ? [['logistics', 'Logisztika'] as const] : []), ...(fleet !== undefined ? [['fleet', 'Flotta'] as const] : [])];
  const offerRow = (o: ShopOffer): React.ReactNode => (
    <div key={o.key} className="flex items-center gap-3 rounded-lg px-3 py-2" style={{ background: T.bg2 }}>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold truncate">{o.name}</div>
        <div className="text-[11px] truncate" style={{ color: T.muted }}>{o.detail}</div>
      </div>
      <button
        type="button"
        disabled={o.buy === null || o.blocked !== null}
        onClick={() => onBuy(o)}
        className="px-3 py-1.5 rounded-md text-xs font-bold shrink-0 disabled:opacity-40"
        style={{ background: o.buy && !o.blocked ? T.violet : T.bg3, color: '#fff' }}
        title={o.blocked ?? undefined}
      >
        {o.price === null ? (o.blocked ?? '–') : formatFt(o.price)}
      </button>
    </div>
  );
  const sections: ReadonlyArray<readonly ['workbench' | 'bags' | 'kiosk', string]> = [['workbench', 'MÉH műhely'], ['bags', 'Zsákok'], ['kiosk', 'Büfé']];
  const allowed = (key: 'workbench' | 'bags' | 'kiosk'): boolean => (key === 'bags' ? access.workbench : access[key]);
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(9, 10, 24, 0.6)' }}>
      <div className="rounded-xl w-full max-w-lg max-h-[80vh] overflow-y-auto" style={{ background: T.bg1, border: `1px solid ${T.border}`, color: T.text }} role="dialog" aria-label="Bolt">
        <div className="flex items-center justify-between px-4 py-3 sticky top-0" style={{ background: T.bg1, borderBottom: `1px solid ${T.border}` }}>
          <div className="font-black">{team ? 'Béla Bá MÉH Telep' : 'Bolt'}</div>
          <div className="text-xs" style={{ color: T.green }}>{formatFt(personal.cash)}</div>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-1 rounded" style={{ background: T.bg3 }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        {tabs.length > 1 && (
          <div className="flex gap-1 px-4 pt-3" role="tablist">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className="px-3 py-1 rounded-md text-xs font-bold" style={{ background: tab === key ? T.violet : T.bg3, color: '#fff' }}>
                {label}
              </button>
            ))}
          </div>
        )}
        {logistics !== undefined && tab === 'logistics' && logistics}
        {fleet !== undefined && tab === 'fleet' && fleet}
        {teamTab && tab === 'team' && (
          <div className="px-4 py-3 space-y-1.5" aria-label="Csapatkassza">
            <div className="text-sm">Csapatkassza: <strong className="tabular-nums" style={{ color: teamTab.funds < 0 ? T.red : T.green }}>{formatFt(teamTab.funds)}</strong></div>
            {TEAM_GROUPS.map((group) => {
              const rows = teamOffers(teamTab).filter((o) => o.group === group);
              return rows.length === 0 ? null : (
                <div key={group} className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold tracking-wider" style={{ color: T.muted }}>{group.toUpperCase()}</div>
                  {rows.map(offerRow)}
                </div>
              );
            })}
          </div>
        )}
        {(tabs.length === 1 || tab === 'shop') && sections.filter(([key]) => allowed(key)).map(([key, title]) => (
          <div key={key} className="px-4 py-3 space-y-1.5">
            <div className="text-[11px] font-bold tracking-wider" style={{ color: T.muted }}>{title.toUpperCase()}</div>
            {key === 'bags' && BAG_TIERS.slice(0, STOCK_TIERS).map((bag, tier) => {
              const row = offers.filter((o) => o.key.startsWith(`bag.${tier}.`));
              return (
                <div key={bag.key} className="flex items-center gap-3 rounded-lg px-3 py-2" style={{ background: T.bg2 }}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{bag.name}</div>
                    <div className="text-[11px] truncate" style={{ color: T.muted }}>{row[0]?.detail} · {formatFt(bag.cost)} / db</div>
                  </div>
                  {row.map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      disabled={o.blocked !== null}
                      onClick={() => onBuy(o)}
                      className="px-2 py-1.5 rounded-md text-xs font-bold shrink-0 disabled:opacity-40"
                      style={{ background: o.blocked ? T.bg3 : T.violet, color: '#fff' }}
                      title={o.blocked ?? (o.price === null ? undefined : formatFt(o.price))}
                    >
                      ×{o.buy?.qty ?? 1}
                    </button>
                  ))}
                </div>
              );
            })}
            {key !== 'bags' && offers.filter((o) => o.section === key).map(offerRow)}
          </div>
        ))}
        <div className="px-4 pb-3 text-[11px]" style={{ color: T.muted }}>Pénzt a mérlegnél kapsz a leadott hulladékért.</div>
      </div>
    </div>
  );
}
