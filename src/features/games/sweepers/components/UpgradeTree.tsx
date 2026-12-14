// A PDA Fejlesztések füle (145): fejlesztési fa a meglévő táblákból; vásárolni a MÉH irodában lehet (C.4).
import React from 'react';
import { SWEEPERS_THEME as T, formatFt } from '../theme';
import { HARD_LEVELS, PACK_LEVELS, TOOLS, WIDTH_LEVELS, ownsTool } from '../lib/tools/catalog';
import { STRUCT_TYPES, T_STRIPPER } from '../lib/logistics/tables';
import { BLUEPRINT_COST } from '../lib/economy/tables';
import { ROBOT_UPGRADES } from '../lib/robots/tables';
import { shopOffers, teamOffers, type ShopOffer, type TeamShop } from './ShopPanel';
import type { PersonalState } from '../debrisTypes';

export type NodeStatus = 'owned' | 'next' | 'locked';

export interface UpgradeNode {
  readonly key: string;
  readonly branch: string;
  readonly label: string;
  readonly price: number;
  readonly status: NodeStatus;
  /** The shop row this node buys (the same `buy_upgrade`), null unless `next`. */
  readonly offer: ShopOffer | null;
}

export const UPGRADE_BRANCHES = ['Eszközök', 'Seprűfej', 'Hátizsák', 'Sörtekeménység', 'Kesztyű', 'Gépek tervrajzai', 'Robotfejlesztések'] as const;
export const NOT_AT_WORKBENCH = 'A MÉH irodában vásárolható';

/** Every node: tools 1–6, width 1–5, backpack 1–4, hardness 1–3, gloves, blueprints 0–3, robot upgrades 0–2. */
export function upgradeTree(p: PersonalState, team?: TeamShop): UpgradeNode[] {
  const shop = new Map(shopOffers(p, team !== undefined).map((o) => [o.key, o]));
  const teamShop = new Map((team ? teamOffers(team) : []).map((o) => [o.key, o]));
  const node = (key: string, branch: string, label: string, price: number, status: NodeStatus, offer: ShopOffer | undefined): UpgradeNode =>
    ({ key, branch, label, price, status, offer: status === 'next' ? offer ?? null : null });
  const out: UpgradeNode[] = TOOLS.filter((t) => t.cost > 0).map((t) =>
    node(`tool.${t.id}`, 'Eszközök', t.name, t.cost, ownsTool(p.owned, t.id) ? 'owned' : 'next', shop.get(`tool.${t.id}`)));
  // a level is locked until the one before it is owned
  const levels = (key: 'width' | 'pack' | 'hard', branch: string, table: readonly { readonly cost: number }[], current: number, label: (l: number) => string): void => {
    for (let l = 1; l < table.length; l++) {
      out.push(node(`${key}.${l}`, branch, label(l), table[l]?.cost ?? 0, l <= current ? 'owned' : l === current + 1 ? 'next' : 'locked', shop.get(key)));
    }
  };
  levels('width', 'Seprűfej', WIDTH_LEVELS, p.widthLvl, (l) => `${l}. szint (+${Math.round((WIDTH_LEVELS[l]?.bonus ?? 0) * 100)} %)`);
  levels('pack', 'Hátizsák', PACK_LEVELS, p.backpackTier, (l) => PACK_LEVELS[l]?.name ?? `${l}. szint`);
  levels('hard', 'Sörtekeménység', HARD_LEVELS, p.hardLvl, (l) => `${l}. szint`);
  const gloves = shop.get('gloves');
  out.push(node('gloves', 'Kesztyű', 'Munkáskesztyű', gloves?.price ?? 0, p.gloves ? 'owned' : 'next', gloves));
  if (team) {
    BLUEPRINT_COST.forEach((cost, tier) => {
      out.push(node(`blueprint.${tier}`, 'Gépek tervrajzai', STRUCT_TYPES[T_STRIPPER + tier]?.name ?? '', cost, ((team.bp >> tier) & 1) === 1 ? 'owned' : 'next', teamShop.get(`blueprint.${tier}`)));
    });
    if (team.robots) {
      const upg = team.robots.upg;
      ROBOT_UPGRADES.forEach((u, tier) => {
        out.push(node(`robotUpg.${tier}`, 'Robotfejlesztések', u.name, u.cost, ((upg >> tier) & 1) === 1 ? 'owned' : 'next', teamShop.get(`robotUpg.${tier}`)));
      });
    }
  }
  return out;
}

const STATUS_LABEL: Readonly<Record<NodeStatus, string>> = { owned: 'Megvan', next: 'Következő', locked: 'Zárolva' };

interface UpgradeTreeProps {
  personal: PersonalState;
  team?: TeamShop;
  /** At the MÉH office workbench (the server's location rule, C.4). */
  workbench: boolean;
  onBuy: (offer: ShopOffer) => void;
}

export default function UpgradeTree({ personal, team, workbench, onBuy }: UpgradeTreeProps) {
  const nodes = upgradeTree(personal, team);
  return (
    <div className="px-4 py-3 space-y-3" aria-label="Fejlesztések">
      {!workbench && <div className="text-[11px]" style={{ color: T.orange }}>{NOT_AT_WORKBENCH} – a fa itt csak mutatja, mi jön.</div>}
      {UPGRADE_BRANCHES.map((branch) => {
        const row = nodes.filter((n) => n.branch === branch);
        if (row.length === 0) return null;
        return (
          <div key={branch} className="space-y-1">
            <div className="text-[11px] font-bold tracking-wider" style={{ color: T.muted }}>{branch.toUpperCase()}</div>
            <div className="flex flex-wrap items-stretch gap-1.5">
              {row.map((n, i) => (
                <React.Fragment key={n.key}>
                  {i > 0 && branch !== 'Eszközök' && branch !== 'Gépek tervrajzai' && branch !== 'Robotfejlesztések' && <div className="self-center w-3 h-px" style={{ background: T.border }} aria-hidden="true" />}
                  <div className="rounded-lg px-2.5 py-1.5 text-[11px] w-40 space-y-1" style={{ background: T.bg2, border: `1px solid ${n.status === 'next' ? T.violet : T.border}`, opacity: n.status === 'locked' ? 0.5 : 1 }} data-status={n.status}>
                    <div className="font-semibold truncate" title={n.label}>{n.label}</div>
                    <div className="flex justify-between tabular-nums" style={{ color: T.muted }}>
                      <span>{STATUS_LABEL[n.status]}</span>
                      <span>{formatFt(n.price)}</span>
                    </div>
                    {n.status === 'next' && (
                      <button
                        type="button"
                        disabled={!workbench || n.offer === null || n.offer.blocked !== null}
                        onClick={() => n.offer && onBuy(n.offer)}
                        title={!workbench ? NOT_AT_WORKBENCH : n.offer?.blocked ?? undefined}
                        className="w-full px-2 py-1 rounded-md font-bold disabled:opacity-40"
                        style={{ background: T.violet, color: '#fff' }}
                      >
                        {workbench ? 'Megveszem' : NOT_AT_WORKBENCH}
                      </button>
                    )}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
