/** What `lib/pptx` hands the UI. All geometry is in EMU. */
import type { DeckState, TextStyle } from './ops';

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Points, already resolved through layout/master/theme inheritance. */
  size?: number;
  /** `#rrggbb` */
  color?: string;
  font?: string;
}

export interface Paragraph {
  runs: Run[];
  align?: TextStyle['align'];
  /** The bullet glyph or number to draw; absent = no bullet. */
  bullet?: string;
  level?: number;
}

export interface Shape {
  id: string;
  kind: 'text' | 'image' | 'table' | 'unsupported';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees. */
  rotation?: number;
  geometry?: 'rect' | 'roundRect' | 'ellipse';
  /** CSS colours. */
  fill?: string;
  line?: string;
  /** `text` covers every box that can hold text, also an empty one. */
  paragraphs?: Paragraph[];
  anchor?: 'top' | 'middle' | 'bottom';
  /** blob: URL for pictures of the file, `/uploads/…` for added ones. */
  imageUrl?: string;
  /** Tables: cell texts (read-only). */
  rows?: string[][];
  /** Unsupported content: a short Hungarian name, e.g. "Diagram". */
  label?: string;
  /** Layout/master decoration: drawn, never selectable. */
  locked?: boolean;
}

export interface Slide {
  id: string;
  /** CSS colour or gradient. */
  background?: string;
  backgroundImageUrl?: string;
  /** In paint order. */
  shapes: Shape[];
}

export interface Deck {
  width: number;
  height: number;
  /** The slides of the file, in file order (`id` = `s<sldId>`). */
  slides: Slide[];
  /** What an added blank slide looks like. */
  blank: Omit<Slide, 'id'>;
}

export interface ParsedDeck {
  deck: Deck;
  /** Revokes the blob URLs. */
  dispose(): void;
}

/*
 * lib/pptx/index.ts exports exactly:
 *
 *   parsePptx(bytes: Uint8Array): Promise<ParsedDeck>
 *     Throws Error with a Hungarian message when the file cannot be read or is too large.
 *
 *   composeSlides(deck: Deck, state: DeckState): Slide[]
 *     Pure: the slides to draw, in `state.slides` order, with patches and added shapes applied
 *     (deleted shapes left out). `Slide.id` is the state's slide id.
 *
 *   exportPptx(bytes: Uint8Array, state: DeckState, loadImage: (src: string) => Promise<Uint8Array>): Promise<Uint8Array>
 *     The original file with the edits written into it; untouched parts stay byte for byte.
 */
export type ComposeSlides = (deck: Deck, state: DeckState) => Slide[];
