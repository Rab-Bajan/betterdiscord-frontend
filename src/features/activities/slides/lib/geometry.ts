export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Which edges a handle moves: -1 left/top, 1 right/bottom, 0 neither. */
export interface Edges {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
}

/** 8 pt in EMU; a line that is thinner already may stay so. */
const MIN_SIZE = 101_600;

/** Resizes a (possibly rotated) box by a pointer move, keeping the opposite edge in place. */
export function resizeBox(box: Box, { dx, dy }: Edges, moveX: number, moveY: number, rotation = 0, keepRatio = false): Box {
  const a = (rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  let w = dx ? Math.max(Math.min(MIN_SIZE, box.w), box.w + dx * (moveX * cos + moveY * sin)) : box.w;
  let h = dy ? Math.max(Math.min(MIN_SIZE, box.h), box.h + dy * (moveY * cos - moveX * sin)) : box.h;
  if (keepRatio && dx && dy && box.w > 0 && box.h > 0) {
    const scale = Math.max(w / box.w, h / box.h);
    w = box.w * scale;
    h = box.h * scale;
  }
  // The box rotates around its centre, so the centre moves by half the growth along the rotated axes
  const cx = (dx * (w - box.w)) / 2;
  const cy = (dy * (h - box.h)) / 2;
  return {
    x: Math.round(box.x + box.w / 2 + cx * cos - cy * sin - w / 2),
    y: Math.round(box.y + box.h / 2 + cx * sin + cy * cos - h / 2),
    w: Math.round(w),
    h: Math.round(h)
  };
}
