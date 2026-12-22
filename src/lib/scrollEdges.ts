/** Edge fade calculation for horizontal tab strips, aware of RTL layout. */

export interface TabFadeSides {
  showLeft: boolean;
  showRight: boolean;
}

export interface ScrollFadeInput {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  rtl: boolean;
}

/**
 * In RTL the start of the list is on the right; in LTR it is on the left.
 * A fade shows on a side only when more tabs exist past that side.
 */
export function computeTabFades(input: ScrollFadeInput): TabFadeSides {
  const max = Math.max(0, input.scrollWidth - input.clientWidth);
  if (max <= 1) return { showLeft: false, showRight: false };
  // Modern browsers use 0 at the start edge and negative scrollLeft in RTL.
  // abs() also handles the same geometry when RTL scrollLeft is reported positive.
  const offset = Math.min(max, Math.abs(input.scrollLeft));
  const canScrollStart = offset > 1;
  const canScrollEnd = offset < max - 1;
  return input.rtl
    ? { showLeft: canScrollEnd, showRight: canScrollStart }
    : { showLeft: canScrollStart, showRight: canScrollEnd };
}
