import { describe, expect, it } from 'vitest';
import { CONTACTS_PAGE_SIZE, clampContactPage, paginateContacts } from './contactPagination';

function makeContacts(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `ct_${i + 1}`);
}

describe('paginateContacts', () => {
  it('shows 50 rows per page and 200 pages for 10,000 contacts', () => {
    const all = makeContacts(10_000);
    expect(CONTACTS_PAGE_SIZE).toBe(50);
    const first = paginateContacts(all, 1);
    expect(first.items).toHaveLength(50);
    expect(first.items[0]).toBe('ct_1');
    expect(first.items[49]).toBe('ct_50');
    expect(first.page).toBe(1);
    expect(first.pageCount).toBe(200);
    expect(first.total).toBe(10_000);
    expect(first.start).toBe(1);
    expect(first.end).toBe(50);
    expect(first.hasPrev).toBe(false);
    expect(first.hasNext).toBe(true);

    const last = paginateContacts(all, 200);
    expect(last.items).toHaveLength(50);
    expect(last.items[0]).toBe('ct_9951');
    expect(last.items[49]).toBe('ct_10000');
    expect(last.start).toBe(9951);
    expect(last.end).toBe(10_000);
    expect(last.hasPrev).toBe(true);
    expect(last.hasNext).toBe(false);
  });

  it('keeps the total and page numbers on an uneven last page', () => {
    const page3 = paginateContacts(makeContacts(101), 3);
    expect(page3.items).toEqual(['ct_101']);
    expect(page3.page).toBe(3);
    expect(page3.pageCount).toBe(3);
    expect(page3.total).toBe(101);
    expect(page3.start).toBe(101);
    expect(page3.end).toBe(101);
    expect(page3.hasNext).toBe(false);
  });

  it('clamps out-of-range and invalid page numbers', () => {
    const all = makeContacts(120);
    expect(paginateContacts(all, 999).page).toBe(3);
    expect(paginateContacts(all, 0).page).toBe(1);
    expect(paginateContacts(all, -4).page).toBe(1);
    expect(paginateContacts(all, Number.NaN).page).toBe(1);
    expect(clampContactPage(2, 5)).toBe(2);
    expect(clampContactPage(8, 5)).toBe(5);
    expect(clampContactPage(0, 5)).toBe(1);
  });

  it('returns one empty page for an empty list', () => {
    const empty = paginateContacts([], 1);
    expect(empty.items).toEqual([]);
    expect(empty.page).toBe(1);
    expect(empty.pageCount).toBe(1);
    expect(empty.total).toBe(0);
    expect(empty.start).toBe(0);
    expect(empty.end).toBe(0);
    expect(empty.hasPrev).toBe(false);
    expect(empty.hasNext).toBe(false);
  });

  it('supports a custom page size', () => {
    const page = paginateContacts(makeContacts(10), 2, 3);
    expect(page.items).toEqual(['ct_4', 'ct_5', 'ct_6']);
    expect(page.pageCount).toBe(4);
    expect(page.start).toBe(4);
    expect(page.end).toBe(6);
  });
});
