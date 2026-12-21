export const CONTACTS_PAGE_SIZE = 50;

export interface ContactPage<T> {
  items: T[];
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  /** 1-based index of the first visible item; 0 when the list is empty. */
  start: number;
  /** 1-based index of the last visible item; 0 when the list is empty. */
  end: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function clampContactPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(Math.trunc(page), 1), Math.max(1, pageCount));
}

export function paginateContacts<T>(
  items: T[],
  page: number,
  pageSize: number = CONTACTS_PAGE_SIZE,
): ContactPage<T> {
  const size = Math.max(1, Math.trunc(pageSize) || CONTACTS_PAGE_SIZE);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = clampContactPage(page, pageCount);
  const startIndex = (current - 1) * size;
  const slice = items.slice(startIndex, startIndex + size);
  return {
    items: slice,
    page: current,
    pageCount,
    pageSize: size,
    total,
    start: total === 0 ? 0 : startIndex + 1,
    end: total === 0 ? 0 : startIndex + slice.length,
    hasPrev: current > 1,
    hasNext: current < pageCount,
  };
}
