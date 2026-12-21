import { describe, expect, it } from 'vitest';
import { captureFocus, hideBackgroundElements, wrapFocusTarget } from './focusTrap';

const first = { id: 'first' };
const middle = { id: 'middle' };
const last = { id: 'last' };
const dialog = { id: 'dialog' };
const outside = { id: 'outside' };
const focusable = [first, middle, last];

describe('wrapFocusTarget', () => {
  it('wraps from the last element to the first with Tab', () => {
    expect(wrapFocusTarget({ focusable, active: last, shiftKey: false, container: dialog })).toBe(first);
  });

  it('wraps from the first element to the last with Shift+Tab', () => {
    expect(wrapFocusTarget({ focusable, active: first, shiftKey: true, container: dialog })).toBe(last);
  });

  it('leaves movement between middle elements to the browser', () => {
    expect(wrapFocusTarget({ focusable, active: first, shiftKey: false, container: dialog })).toBeNull();
    expect(wrapFocusTarget({ focusable, active: middle, shiftKey: false, container: dialog })).toBeNull();
    expect(wrapFocusTarget({ focusable, active: middle, shiftKey: true, container: dialog })).toBeNull();
    expect(wrapFocusTarget({ focusable, active: last, shiftKey: true, container: dialog })).toBeNull();
  });

  it('pulls focus back inside from the container or an outside element', () => {
    expect(wrapFocusTarget({ focusable, active: dialog, shiftKey: false, container: dialog })).toBe(first);
    expect(wrapFocusTarget({ focusable, active: dialog, shiftKey: true, container: dialog })).toBe(last);
    expect(wrapFocusTarget({ focusable, active: null, shiftKey: false, container: dialog })).toBe(first);
    expect(wrapFocusTarget({ focusable, active: outside, shiftKey: true, container: dialog })).toBe(last);
  });

  it('keeps a single focusable element in place', () => {
    expect(wrapFocusTarget({ focusable: [first], active: first, shiftKey: false })).toBe(first);
    expect(wrapFocusTarget({ focusable: [first], active: first, shiftKey: true })).toBe(first);
  });

  it('does nothing when there is no focusable element', () => {
    expect(wrapFocusTarget({ focusable: [], active: dialog, shiftKey: false, container: dialog })).toBeNull();
  });
});

describe('focus return after closing', () => {
  it('returns focus to the opener element once', () => {
    let focusCount = 0;
    const opener = {
      focus() {
        focusCount += 1;
      },
    };
    const handle = captureFocus(opener);
    expect(handle.previous).toBe(opener);
    handle.restore();
    handle.restore();
    expect(focusCount).toBe(1);
  });

  it('handles a missing opener without errors', () => {
    const handle = captureFocus(null);
    expect(handle.previous).toBeNull();
    expect(() => handle.restore()).not.toThrow();
  });
});

describe('hideBackgroundElements', () => {
  it('marks background elements aria-hidden and restores previous values', () => {
    const attrs = new Map<string, string>();
    const make = (name: string) => ({
      setAttribute: (key: string, value: string) => {
        attrs.set(`${name}:${key}`, value);
      },
      removeAttribute: (key: string) => {
        attrs.delete(`${name}:${key}`);
      },
      getAttribute: (key: string) => attrs.get(`${name}:${key}`) ?? null,
    });
    const app = make('app');
    const modal = make('modal');
    modal.setAttribute('aria-hidden', 'false');

    const restore = hideBackgroundElements([app, modal]);
    expect(attrs.get('app:aria-hidden')).toBe('true');
    expect(attrs.get('modal:aria-hidden')).toBe('true');

    restore();
    expect(attrs.has('app:aria-hidden')).toBe(false);
    expect(attrs.get('modal:aria-hidden')).toBe('false');
  });
});
