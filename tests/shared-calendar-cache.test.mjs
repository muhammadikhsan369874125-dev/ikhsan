import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHARED_CALENDAR_CACHE_KEY,
  readSharedCalendarCache,
  writeSharedCalendarCache
} from '../shared-calendar-cache.mjs';

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values
  };
}

test('menyimpan dan membaca cache kalender dengan timestamp', () => {
  const storage = createStorage();
  const items = [{ id: 'event-1', title: 'Expired Keju', category: 'Keju' }];
  assert.equal(writeSharedCalendarCache(storage, items, '2026-12-28T10:00:00.000Z'), true);
  assert.deepEqual(readSharedCalendarCache(storage), {
    savedAt: '2026-12-28T10:00:00.000Z',
    items
  });
});

test('mengembalikan null jika cache belum tersedia atau JSON rusak', () => {
  const storage = createStorage();
  assert.equal(readSharedCalendarCache(storage), null);
  storage.setItem(SHARED_CALENDAR_CACHE_KEY, '{json rusak');
  assert.equal(readSharedCalendarCache(storage), null);
});

test('mengabaikan entri cache yang tidak memiliki ID dan nama', () => {
  const storage = createStorage();
  storage.setItem(SHARED_CALENDAR_CACHE_KEY, JSON.stringify({
    savedAt: '2026-12-28T10:00:00.000Z',
    items: [
      { id: 'event-1', title: 'Expired Keju' },
      { id: '', title: 'Tanpa ID' },
      { id: 'event-3' },
      null
    ]
  }));
  assert.deepEqual(readSharedCalendarCache(storage).items, [
    { id: 'event-1', title: 'Expired Keju' }
  ]);
});

test('gagal menulis cache secara aman tanpa menghentikan aplikasi', () => {
  const storage = {
    setItem() { throw new Error('storage quota exceeded'); }
  };
  assert.equal(writeSharedCalendarCache(storage, []), false);
});
