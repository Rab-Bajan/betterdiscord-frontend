import { fmtTime } from '../../lib/kitchen';
import { LAB_STATS, MAX_LEVEL, abilityUnlocked, labLevel, levelPercent, researchCost } from '../../lib/lab';
import { fmt, horseById } from '../../lib/shop';
import type { TabProps } from '../RiderShop';

export default function LabTab({ state, game }: TabProps) {
  const { id: horseId, name } = horseById(state.current);
  const { samples, job } = state.lab;
  const running = job && {
    horse: horseById(job.horse).name,
    stat: LAB_STATS.find((s) => s.id === job.stat)!.name,
    total: researchCost(job.horse, labLevel(state.lab, job.horse, job.stat) + 1).seconds,
  };
  return (
    <>
      <p className="mb-3 text-sm">
        <b className="text-[#7fd4ff]">{samples} DNS-minta</b>. Minta a találatokból esik: repülőből mindig, autóból és járókelőből néha.
      </p>
      {job && running ? (
        <div className="mb-4 rounded-xl border border-[#7fd4ff]/50 bg-white/5 p-3">
          <p className="mb-2 text-sm font-semibold">Folyamatban: {running.horse}, {running.stat.toLowerCase()}. Még {fmtTime(job.left)} lovaglás (bármelyik lovon).</p>
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-white/15">
            <div className="h-full bg-[#7fd4ff]" style={{ width: `${(1 - job.left / running.total) * 100}%` }} />
          </div>
        </div>
      ) : (
        <p className="mb-4 text-xs opacity-80">Egyszerre egy kutatás fut, az ideje csak lovaglás közben telik.</p>
      )}

      <h3 className="text-xl font-extrabold">{name} DNS-e</h3>
      <p className="mb-3 text-xs opacity-80">
        {abilityUnlocked(state, horseId)
          ? <b className="text-[#7bd88f]">Minden szint kész, a szuperképesség feloldva.</b>
          : `Mind a ${LAB_STATS.length * MAX_LEVEL} szint után a ló szuperképessége is feloldódik. Másik lóhoz előbb nyergeld fel a Lovak fülön.`}
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {LAB_STATS.map(({ id, name: stat }) => {
          const level = labLevel(state.lab, horseId, id);
          const cost = level < MAX_LEVEL ? researchCost(horseId, level + 1) : null;
          const busy = job?.horse === horseId && job.stat === id;
          return (
            <div key={id} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-4">
              <h4 className="text-lg font-bold">{stat} <span className="text-sm text-[#ffd75e]">{level}. szint / {MAX_LEVEL}</span></h4>
              <div aria-hidden="true" className="flex gap-1">
                {Array.from({ length: MAX_LEVEL }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < level ? 'bg-[#7bd88f]' : 'bg-white/15'}`} />)}
              </div>
              <p className="text-sm">Most {levelPercent(level)}{cost && `, a következő szinttel ${levelPercent(level + 1)}`}</p>
              <p className="flex-1 text-xs opacity-80">{cost && `${cost.samples} DNS-minta, ${fmt(cost.price)}, ${fmtTime(cost.seconds)} lovaglás`}</p>
              <button
                type="button"
                className={`${cost ? 'rider-btn' : 'rider-ghost'} py-2 text-sm disabled:cursor-default disabled:opacity-60`}
                disabled={!cost || !!job || samples < cost.samples || state.money < cost.price}
                aria-label={cost ? `${stat} ${level + 1}. szint kutatása` : undefined}
                onClick={() => game.research(id)}
              >
                {!cost ? 'Legjobb szint' : busy ? 'Kutatás folyik' : 'Kutatás'}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
