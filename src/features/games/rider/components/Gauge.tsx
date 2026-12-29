/** A labelled bar of the HUD; `value` is 0..1. */
export default function Gauge({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="rider-panel w-36 px-3 py-2">
      <span className="mb-1 block text-[11px] uppercase leading-none tracking-widest opacity-70">{label}</span>
      <div className="h-2 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full" style={{ width: `${value * 100}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}
