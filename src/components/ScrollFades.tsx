import { useEffect, useState, type RefObject } from 'react';
import { computeTabFades, type TabFadeSides } from '../lib/scrollEdges';

const NO_FADES: TabFadeSides = { showLeft: false, showRight: false };

/** Tracks whether the horizontal strip has hidden tabs on either side. */
export function useTabFadeSides(
  ref: RefObject<HTMLElement>,
  deps: unknown[] = [],
): TabFadeSides {
  const [sides, setSides] = useState<TabFadeSides>(NO_FADES);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const rtl = window.getComputedStyle(el).direction === 'rtl';
      setSides(
        computeTabFades({
          scrollLeft: el.scrollLeft,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          rtl,
        }),
      );
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update);
      observer.observe(el);
    }
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps]);

  return sides;
}

/** Fade overlays on the side(s) where tabs are out of view. Decorative only. */
export function TabFadeOverlay({ sides }: { sides: TabFadeSides }) {
  return (
    <>
      {sides.showLeft && (
        <span
          aria-hidden
          data-tab-fade="left"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-warm via-warm/75 to-transparent"
        />
      )}
      {sides.showRight && (
        <span
          aria-hidden
          data-tab-fade="right"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-warm via-warm/75 to-transparent"
        />
      )}
    </>
  );
}
