import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { GREEN, INGREDIENTS, RECIPES, accuracyAt, fmtTime, ingredientName, isUnlocked, mealPercent, nextStep } from '../../lib/kitchen';
import type { IngredientId } from '../../lib/kitchen';
import { fmt } from '../../lib/shop';
import type { TabProps } from '../RiderShop';

const DRAG_START = 6; // px, less is a click

function IngredientIcon({ id }: { id: IngredientId }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="pointer-events-none h-12 w-12" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {id === 'zab' && <>
        <path d="M24 45V8" stroke="#b98a2c" strokeWidth="2.5" />
        <path d="M24 4c4 4 4 8 0 12-4-4-4-8 0-12ZM22 24c-7 0-10-3-11-9 7 0 11 3 11 9ZM26 24c7 0 10-3 11-9-7 0-11 3-11 9ZM22 35c-7 0-10-3-11-9 7 0 11 3 11 9ZM26 35c7 0 10-3 11-9-7 0-11 3-11 9Z" fill="#e9c15a" />
      </>}
      {id === 'repa' && <>
        <path d="M30 17 25 5M32 17l4-13M33 18l12-6" stroke="#4fae55" strokeWidth="4" />
        <path d="M23 15c6-4 14 4 10 10C27 34 16 42 5 44 7 32 14 21 23 15Z" fill="#f07f26" />
        <path d="m19 22 5 4M14 30l5 4" stroke="#b9550f" strokeWidth="2" />
      </>}
      {id === 'alma' && <>
        <path d="M24 14c-8-6-19 0-18 12 1 11 9 19 18 16 9 3 17-5 18-16 1-12-10-18-18-12Z" fill="#d8323c" />
        <path d="M24 14c0-5 1-8 4-11" stroke="#6b4423" strokeWidth="3" />
        <path d="M28 9c3-5 8-6 13-5-2 5-7 7-13 5Z" fill="#4fae55" />
        <path d="M12 25c0-4 2-6 5-7" stroke="#ff9a9f" strokeWidth="3" />
      </>}
      {id === 'mez' && <>
        <path d="M10 17h28c4 8 4 18 0 26H10c-4-8-4-18 0-26Z" fill="#f2a51e" />
        <path d="M9 7h30v8H9Z" fill="#8a5228" />
        <path d="M13 25h22v11H13Z" fill="#fff4d8" />
        <path d="m24 26 4 2v4l-4 2-4-2v-4Z" fill="#f2a51e" />
      </>}
    </svg>
  );
}

export default function KitchenTab({ state, game }: TabProps) {
  const { stock, cooked, meal } = state.kitchen;
  const [recipe, setRecipe] = useState(RECIPES[0]!);
  /** How many steps are in the trough. They leave the stock only when the meal is ready, so walking away costs nothing. */
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState('');
  const [refused, setRefused] = useState<IngredientId | null>(null);
  const [drag, setDrag] = useState<{ id: IngredientId; fromX: number; fromY: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const work = useRef<HTMLDivElement>(null);
  const trough = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);

  const next = nextStep(recipe, added);
  useEffect(() => { if (!next) stopButton.current?.focus(); }, [next]); // so Space stops the bar

  const left = (id: IngredientId) => stock[id] - (recipe.steps.indexOf(id) >= 0 && recipe.steps.indexOf(id) < added ? 1 : 0);

  const add = (id: IngredientId) => {
    if (!next) return;
    if (id !== next || left(id) < 1) {
      setRefused(id);
      setMessage(id !== next ? `Most nem ez kell, hanem: ${ingredientName(next)}.` : `Elfogyott: ${ingredientName(id)}. Vegyél előbb!`);
      return;
    }
    setAdded(added + 1);
    setMessage('');
  };

  const start = (r: typeof recipe) => { setRecipe(r); setAdded(0); setMessage(''); };

  const stop = () => {
    // What the player sees is what counts, so the position is read from the screen.
    const b = bar.current!.getBoundingClientRect(), m = marker.current!.getBoundingClientRect();
    const accuracy = accuracyAt((m.left + m.width / 2 - b.left) / b.width);
    const made = game.cook(recipe, accuracy);
    start(recipe);
    if (made) setMessage(`${accuracy === 1 ? 'Tökéletes!' : accuracy > 0.5 ? 'Finom lett!' : 'Kicsit odakapott.'} ${mealPercent(made)} sebesség ${fmtTime(made.total)} percig.`);
    work.current?.focus(); // the button is gone
  };

  const onStopKey = (e: KeyboardEvent) => {
    // Space is handled here because a button reacts to it only on release; a repeat is still the press that added the last ingredient.
    if (e.code === 'Space' || e.repeat) e.preventDefault();
    if (e.code === 'Space' && !e.repeat) stop();
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>, id: IngredientId) => {
    if (e.button !== 0) return;
    dragged.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, fromX: e.clientX, fromY: e.clientY, x: 0, y: 0 });
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag) return;
    const x = e.clientX - drag.fromX, y = e.clientY - drag.fromY;
    if (Math.hypot(x, y) > DRAG_START) dragged.current = true;
    if (dragged.current) setDrag({ ...drag, x, y });
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!drag) return;
    setDrag(null);
    const r = trough.current!.getBoundingClientRect();
    if (dragged.current && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) add(drag.id);
  };
  // Also fires after a drag, which has been dealt with; from the keyboard `detail` is 0.
  const onClick = (e: MouseEvent, id: IngredientId) => { if (!e.detail || !dragged.current) add(id); };

  return (
    <div ref={work} tabIndex={-1} className="outline-none">
      <p className="mb-3 text-sm">
        {meal
          ? <><b className="text-[#7bd88f]">{mealPercent(meal)} sebesség</b>, még {fmtTime(meal.left)}. Új étel a régi helyébe lép.</>
          : 'A lovad most éhes. A jó étel gyorsabbá teszi, bármelyik lovon ülsz; az ideje csak lovaglás közben telik.'}
      </p>

      <h3 className="mb-2 text-xl font-extrabold">Receptek</h3>
      <div className="mb-5 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        {RECIPES.map((r) => {
          const open = isUnlocked(state.kitchen, r);
          return (
            <button key={r.name} type="button" aria-pressed={r === recipe} disabled={!open} onClick={() => start(r)}
              className={`rider-ghost border p-3 text-left disabled:opacity-60 ${r === recipe ? 'border-[#ffd75e]' : 'border-white/10'}`}>
              <span className="block font-bold">{r.name}</span>
              <span className="block text-xs opacity-80">{r.steps.map(ingredientName).join(' → ')}</span>
              <span className="block text-xs font-bold text-[#ffd75e]">
                {open ? `${r === RECIPES[0] ? '' : 'legfeljebb '}${mealPercent(r)}, ${r.seconds / 60} perc` : `Még ${r.after - cooked} étel után`}
              </span>
            </button>
          );
        })}
      </div>

      <h3 className="mb-1 text-xl font-extrabold">Hozzávalók</h3>
      <p role="status" className="mb-2 text-sm font-semibold">{message || 'Húzd őket a vályúba a recept sorrendjében, vagy kattints rájuk.'}</p>
      <div className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
        {INGREDIENTS.map(({ id, name, price }) => (
          <div key={id} className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
            <button
              type="button"
              aria-label={`${name} a vályúba, van ${left(id)}`}
              className={`rider-ghost rider-food flex w-full cursor-grab flex-col items-center p-2 ${drag?.id === id && dragged.current ? 'rider-food-held' : ''} ${refused === id ? 'rider-food-refused' : ''} ${left(id) < 1 ? 'opacity-50' : ''}`}
              style={drag?.id === id ? { translate: `${drag.x}px ${drag.y}px` } : undefined}
              onPointerDown={(e) => onPointerDown(e, id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDrag(null)}
              onClick={(e) => onClick(e, id)}
              onAnimationEnd={() => setRefused(null)}
            >
              <IngredientIcon id={id} />
              <span className="font-bold">{name}</span>
              <span className="text-xs opacity-80">{left(id)} db</span>
            </button>
            <button type="button" className="rider-btn w-full py-1.5 text-sm disabled:opacity-60" disabled={state.money < price} aria-label={`${name} vétele: ${fmt(price)}`} onClick={() => game.buyIngredient(id)}>
              {fmt(price)}
            </button>
          </div>
        ))}
      </div>

      <div ref={trough} className={`rounded-b-[2.5rem] rounded-t-lg border-4 border-[#8a5228] bg-[#4a2a16]/70 p-4 ${drag && dragged.current ? 'outline-dashed outline-2 outline-[#ffd75e]' : ''}`}>
        <h3 className="mb-2 text-center text-lg font-extrabold">Vályú: {recipe.name}</h3>
        <ol className="flex flex-wrap justify-center gap-3">
          {recipe.steps.map((id, i) => (
            <li key={id} className={`flex w-20 flex-col items-center rounded-xl border p-1.5 text-xs ${i < added ? 'border-[#7bd88f] bg-white/10' : i === added ? 'border-[#ffd75e]' : 'border-white/15'}`}>
              <span className={i < added ? '' : 'opacity-30'}><IngredientIcon id={id} /></span>
              {i + 1}. {ingredientName(id)}{i < added && <span className="sr-only"> (bent van)</span>}
            </li>
          ))}
        </ol>
        {!next && (
          <div className="mx-auto mt-4 max-w-md text-center">
            <div ref={bar} aria-hidden="true" className="relative mb-3 h-6 overflow-hidden rounded-full bg-gradient-to-r from-[#c8402c] via-[#e3ab3a] to-[#c8402c]">
              <div className="absolute inset-y-0 bg-[#35b45a]" style={{ left: `${(0.5 - GREEN) * 100}%`, width: `${GREEN * 200}%` }} />
              <div ref={marker} className="rider-stir absolute inset-y-0 -ml-1 w-2 rounded-full bg-white shadow-[0_0_6px_#000]" />
            </div>
            <button ref={stopButton} type="button" className="rider-btn px-6 py-2" onKeyDown={onStopKey} onClick={stop}>Kész a keverés! (Space)</button>
            <p className="mt-2 text-xs opacity-80">
              Állítsd meg a zöld részen! {recipe === RECIPES[0] ? 'Itt még csak gyakorolsz, a többi étel viszont ettől lesz erősebb és tartósabb.' : 'Minél pontosabb, annál erősebb és tartósabb az étel.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
