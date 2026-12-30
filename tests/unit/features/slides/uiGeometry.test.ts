import { describe, expect, it } from 'vitest';
import { resizeBox } from '../../../../src/features/activities/slides/lib/geometry';

const box = { x: 1_000_000, y: 1_000_000, w: 2_000_000, h: 1_000_000 };

describe('resizeBox', () => {
  it('moves only the dragged edges', () => {
    expect(resizeBox(box, { dx: 1, dy: 0 }, 500_000, 999)).toEqual({ ...box, w: 2_500_000 });
    expect(resizeBox(box, { dx: -1, dy: -1 }, 500_000, -200_000)).toEqual({ x: 1_500_000, y: 800_000, w: 1_500_000, h: 1_200_000 });
  });

  it('stops at the smallest size without moving the opposite edge', () => {
    const r = resizeBox(box, { dx: -1, dy: 0 }, 9_000_000, 0);
    expect(r.w).toBe(101_600);
    expect(r.x + r.w).toBe(3_000_000);
  });

  it('keeps the ratio of pictures', () => {
    const r = resizeBox(box, { dx: 1, dy: 1 }, 1_000_000, 0, 0, true);
    expect(r).toEqual({ x: 1_000_000, y: 1_000_000, w: 3_000_000, h: 1_500_000 });
  });

  it('follows the pointer on a box turned by 90 degrees', () => {
    // Its right edge points down: dragging down grows the width, and the top end stays where it was
    const r = resizeBox(box, { dx: 1, dy: 0 }, 0, 400_000, 90);
    expect(r).toMatchObject({ w: 2_400_000, h: 1_000_000 });
    const top = (b: typeof box) => b.y + b.h / 2 - b.w / 2;
    expect(top(r)).toBe(top(box));
    expect(r.x + r.w / 2).toBe(box.x + box.w / 2);
  });
});
