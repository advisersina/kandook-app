import { describe, expect, it } from 'vitest';
import { computeTabFades } from './scrollEdges';

describe('computeTabFades', () => {
  it('shows only the end-side fade at the start in RTL', () => {
    // At the right edge: more tabs are hidden toward the left (end) side.
    expect(
      computeTabFades({ scrollLeft: 0, scrollWidth: 600, clientWidth: 300, rtl: true }),
    ).toEqual({ showLeft: true, showRight: false });
  });

  it('shows both fades in the middle in RTL', () => {
    expect(
      computeTabFades({ scrollLeft: -150, scrollWidth: 600, clientWidth: 300, rtl: true }),
    ).toEqual({ showLeft: true, showRight: true });
  });

  it('removes the end-side fade at the end in RTL', () => {
    expect(
      computeTabFades({ scrollLeft: -300, scrollWidth: 600, clientWidth: 300, rtl: true }),
    ).toEqual({ showLeft: false, showRight: true });
  });

  it('mirrors the fades for LTR', () => {
    expect(computeTabFades({ scrollLeft: 0, scrollWidth: 600, clientWidth: 300, rtl: false })).toEqual({
      showLeft: false,
      showRight: true,
    });
    expect(computeTabFades({ scrollLeft: 150, scrollWidth: 600, clientWidth: 300, rtl: false })).toEqual({
      showLeft: true,
      showRight: true,
    });
    expect(computeTabFades({ scrollLeft: 300, scrollWidth: 600, clientWidth: 300, rtl: false })).toEqual({
      showLeft: true,
      showRight: false,
    });
  });

  it('shows no fade when there is no overflow or at tiny rounding offsets', () => {
    expect(computeTabFades({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300, rtl: true })).toEqual({
      showLeft: false,
      showRight: false,
    });
    expect(computeTabFades({ scrollLeft: 0, scrollWidth: 280, clientWidth: 300, rtl: false })).toEqual({
      showLeft: false,
      showRight: false,
    });
    expect(computeTabFades({ scrollLeft: -299.5, scrollWidth: 600, clientWidth: 300, rtl: true })).toEqual({
      showLeft: false,
      showRight: true,
    });
  });
});
