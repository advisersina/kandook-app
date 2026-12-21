/** Helpers for keeping keyboard focus inside dialogs and bottom sheets. */

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** Visible, keyboard-focusable elements inside a container, in DOM order. */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null,
  );
}

/**
 * Returns the element that should receive focus to wrap around the container,
 * or null when the browser default Tab movement stays inside and can continue.
 */
export function wrapFocusTarget<T>(args: {
  focusable: T[];
  active: T | null;
  shiftKey: boolean;
  container?: T | null;
}): T | null {
  const { focusable, active, shiftKey } = args;
  if (focusable.length === 0) return null;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!active || active === args.container || !focusable.includes(active)) {
    return shiftKey ? last : first;
  }
  if (shiftKey && active === first) return last;
  if (!shiftKey && active === last) return first;
  return null;
}

export interface FocusHandle {
  focus(): void;
}

export interface FocusReturn {
  previous: FocusHandle | null;
  /** Focuses the element that was active before opening, once. */
  restore(): void;
}

/** Remembers the element that opened a dialog so focus can return to it after closing. */
export function captureFocus(active: FocusHandle | null): FocusReturn {
  let restored = false;
  return {
    previous: active,
    restore() {
      if (restored) return;
      restored = true;
      active?.focus();
    },
  };
}

export interface AriaHiddenElement {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getAttribute(name: string): string | null;
}

/** Hides background elements from screen readers and returns a function that restores them. */
export function hideBackgroundElements(elements: AriaHiddenElement[]): () => void {
  const previous = elements.map((element) => ({ element, value: element.getAttribute('aria-hidden') }));
  elements.forEach((element) => element.setAttribute('aria-hidden', 'true'));
  return () => {
    previous.forEach(({ element, value }) => {
      if (value === null) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', value);
    });
  };
}
