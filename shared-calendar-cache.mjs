export const SHARED_CALENDAR_CACHE_KEY = 'naga-shared-calendar-cache-v1';

export function readSharedCalendarCache(storage) {
  if (!storage || typeof storage.getItem !== 'function') return null;

  try {
    const parsed = JSON.parse(storage.getItem(SHARED_CALENDAR_CACHE_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.items)) return null;

    const items = parsed.items.filter(item =>
      item &&
      typeof item.id === 'string' &&
      typeof item.title === 'string'
    );

    return {
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      items
    };
  } catch {
    return null;
  }
}

export function writeSharedCalendarCache(storage, items, savedAt = new Date().toISOString()) {
  if (!storage || typeof storage.setItem !== 'function' || !Array.isArray(items)) {
    return false;
  }

  try {
    storage.setItem(SHARED_CALENDAR_CACHE_KEY, JSON.stringify({
      savedAt,
      items
    }));
    return true;
  } catch {
    return false;
  }
}
