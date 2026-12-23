/** Decorative: moves while the radio is audible, flat otherwise. */
export default function Equalizer({ on, className = '' }: { on: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={`radio-eq ${on ? 'radio-eq-on' : ''} ${className}`}>
      <i /><i /><i /><i /><i />
    </span>
  );
}
