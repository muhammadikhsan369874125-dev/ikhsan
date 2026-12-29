import { CapacitorCalendar } from '@capgo/capacitor-calendar';
import { LocalNotifications } from '@capacitor/local-notifications';

const CHANNEL_ID = 'exp-management-alerts-v281';
const OWNED_IDS_KEY = 'naga-notification-ids-v261';
const MAX_FUTURE_NOTIFICATIONS = 450;
const HORIZON_DAYS = 730;

async function readCalendarEvents() {
  const permission = await CapacitorCalendar.requestReadOnlyCalendarAccess();

  if (permission.result !== 'granted') {
    throw new Error('Izin kalender belum diberikan.');
  }

  const from = new Date(2025, 0, 1).getTime();
  const to = new Date(2035, 0, 1).getTime();
  const { result } = await CapacitorCalendar.listEventsInRange({ from, to });

  return result
    // Never re-import reminder events created by this app into its own product list.
    .filter(event => {
      const title = String(event.title || '');
      const description = String(event.description || '');
      return !/^(?:Naga Swalayan · Expired Management|Exp Management · Product Expiry Control)/i.test(description) &&
        !/^(Tindakan Produk|Expired Produk) ·/i.test(title);
    })
    .map(event => ({
      id: String(event.id),
      title: event.title || '',
      description: event.description || '',
      startDate: event.startDate,
      endDate: event.endDate,
      url: event.url || '',
      calendarId: event.calendarId || ''
    }));
}

const LOCAL_CALENDAR_MAP_KEY = 'naga-local-calendar-map-v1';
const LOCAL_CALENDAR_SYNC_ENABLED_KEY = 'naga-local-calendar-sync-enabled-v1';

function readLocalCalendarMap() {
  try {
    const value = JSON.parse(localStorage.getItem(LOCAL_CALENDAR_MAP_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function writeLocalCalendarMap(value) {
  localStorage.setItem(LOCAL_CALENDAR_MAP_KEY, JSON.stringify(value));
}

function nativeDateAtEight(dateOnly) {
  const date = localDateAtEight(dateOnly);
  return date ? date.getTime() : null;
}

async function syncSharedEventsToDeviceCalendar(items) {
  if (!Array.isArray(items)) throw new Error('Data kalender bersama tidak valid.');
  if (!items.length) return { created: 0, updated: 0, removed: 0, skipped: 0 };

  const permission = await CapacitorCalendar.requestFullCalendarAccess();
  if (permission.result !== 'granted') {
    throw new Error('Izin kalender perangkat tidak diberikan.');
  }

  const available = await CapacitorCalendar.listCalendars();
  const calendars = available.result || [];
  const googleCalendar = calendars.find(calendar =>
    /google/i.test(calendar.accountName || '') ||
    /gmail\.com/i.test(calendar.ownerAccount || '')
  );
  let defaultCalendar = null;
  try {
    const result = await CapacitorCalendar.getDefaultCalendar();
    defaultCalendar = result.result || null;
  } catch {}
  // Prefer the user's Google calendar; fall back to their device default calendar.
  const calendarId = googleCalendar?.id ||
    defaultCalendar?.id ||
    calendars.find(calendar => calendar.visible !== false)?.id ||
    calendars[0]?.id ||
    null;
  if (!calendarId) throw new Error('Tidak ditemukan kalender perangkat yang dapat digunakan.');

  const mapping = readLocalCalendarMap();
  const wanted = new Set();
  let created = 0;
  let updated = 0;
  let removed = 0;
  let skipped = 0;

  const entries = [];
  for (const item of items) {
    if (!item || !item.id) continue;
    const title = String(item.title || 'Produk tanpa nama').slice(0, 180);
    for (const kind of ['action', 'expiry']) {
      const date = kind === 'action' ? item.actionDate : item.expiryDate;
      const startDate = nativeDateAtEight(date);
      if (!startDate) continue;
      const key = String(item.id) + ':' + kind;
      wanted.add(key);
      entries.push({
        key,
        date,
        title: kind === 'action'
          ? 'Tindakan Produk · ' + title
          : 'Expired Produk · ' + title,
        description: [
          'Exp Management · Product Expiry Control',
          'Produk: ' + title,
          'Kategori: ' + String(item.category || 'Lainnya'),
          'Status: ' + (item.done ? 'Sudah ditangani' : 'Belum ditangani'),
          'Kode agenda: ' + String(item.id)
        ].join('\n'),
        startDate
      });
    }
  }

  // Serial writes keep native CalendarContract work lightweight and reliable.
  for (const entry of entries.slice(0, 200)) {
    const previous = mapping[entry.key];
    const signature = [entry.date, entry.title, entry.description].join('|');
    if (previous?.id && previous.signature === signature && previous.calendarId === calendarId) {
      skipped++;
      continue;
    }
    if (previous?.id) {
      try {
        await CapacitorCalendar.deleteEvent({ id: previous.id });
        removed++;
      } catch {}
    }
    const result = await CapacitorCalendar.createEvent({
      title: entry.title,
      description: entry.description,
      location: 'Naga Swalayan',
      calendarId,
      startDate: entry.startDate,
      endDate: entry.startDate + 30 * 60 * 1000,
      isAllDay: false,
      alerts: []
    });
    mapping[entry.key] = {
      id: result.id,
      date: entry.date,
      signature,
      calendarId
    };
    writeLocalCalendarMap(mapping);
    created++;
    if (previous?.id) updated++;
  }

  for (const key of Object.keys(mapping)) {
    if (wanted.has(key)) continue;
    try {
      await CapacitorCalendar.deleteEvent({ id: mapping[key].id });
      removed++;
    } catch {}
    delete mapping[key];
  }
  writeLocalCalendarMap(mapping);
  localStorage.setItem(LOCAL_CALENDAR_SYNC_ENABLED_KEY, '1');

  return { created, updated, removed, skipped, limitReached: entries.length > 200 };
}

window.NagaCalendar = {
  readCalendarEvents,
  syncSharedEvents: syncSharedEventsToDeviceCalendar
};
window.NAGA_CALENDAR_SCRIPT_LOADED = true;

function localDateAtEight(dateOnly) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateOnly || ''))) return null;
  const [year, month, day] = dateOnly.split('-').map(Number);
  const date = new Date(year, month - 1, day, 8, 0, 0, 0);

  // Reject invalid dates such as 2027-02-31.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) return null;

  return date;
}

function promoReminderDate(item) {
  const expiry = localDateAtEight(item?.expiryDate);
  if (!expiry) return null;
  const category = String(item.category || '').toLocaleLowerCase('id-ID');
  const name = String(item.title || '').toLocaleLowerCase('id-ID');
  let days = null;
  let months = null;

  if (category.includes('keju') || category.includes('cheese')) months = 1;
  else if (category.includes('frozen') || category.includes('beku')) months = 3;
  else if ((category.includes('telur') || category.includes('egg')) &&
      /fiesta|so\\s*good/i.test(name)) days = 16;
  else if ((category.includes('sosis') || category.includes('bakso')) &&
      /single|pcs|satuan/i.test(name)) days = 7;

  if (months !== null) {
    const targetDay = expiry.getDate();
    const reminder = new Date(expiry.getFullYear(), expiry.getMonth() - months, 1, 8, 0, 0, 0);
    const lastDay = new Date(reminder.getFullYear(), reminder.getMonth() + 1, 0).getDate();
    reminder.setDate(Math.min(targetDay, lastDay));
    return reminder;
  }
  if (days !== null) {
    const reminder = new Date(expiry);
    reminder.setDate(reminder.getDate() - days);
    return reminder;
  }
  return null;
}

function stableNotificationId(itemId, kind) {
  const source = `${String(itemId)}:${kind}`;
  let hash = 2166136261;

  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  // Keep IDs positive, stable, and in a reserved range for this app.
  return 1500000000 + (Math.abs(hash >>> 0) % 500000000);
}

function readOwnedIds() {
  try {
    const value = JSON.parse(localStorage.getItem(OWNED_IDS_KEY) || '[]');
    return Array.isArray(value) ? value.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

async function ensureNotificationChannel() {
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: 'Pengingat Produk Exp Management',
    description: 'Pengingat jadwal tindakan dan tanggal kedaluwarsa produk.',
    importance: 4,
    sound: 'naga_notification.wav',
    vibration: true
  });
}

async function scheduleProductNotifications(items, options = {}) {
  const requestPermission = options.requestPermission === true;
  const permission = requestPermission
    ? await LocalNotifications.requestPermissions()
    : await LocalNotifications.checkPermissions();

  if (permission.display !== 'granted') {
    return {
      scheduled: 0,
      skipped: true,
      reason: 'Izin notifikasi belum diberikan.'
    };
  }

  await ensureNotificationChannel();

  let exactAllowed = false;
  try {
    const exact = await LocalNotifications.checkExactNotificationSetting();
    exactAllowed = exact.exact_alarm === 'granted';
  } catch {
    // Use inexact scheduling if the Android exact-alarm state cannot be read.
    exactAllowed = false;
  }

  const now = Date.now();
  const horizon = now + HORIZON_DAYS * 24 * 60 * 60 * 1000;
  const desired = [];

  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.done) continue;

    const title = String(item.title || 'Produk tanpa nama').slice(0, 180);
    const entries = [
      {
        kind: 'action',
        date: item.actionDate,
        notificationTitle: 'Pengingat Tindakan Produk',
        body: `${title} — jadwal tindakan produk hari ini.`
      },
      {
        kind: 'expiry',
        date: item.expiryDate,
        notificationTitle: 'Peringatan Produk Kedaluwarsa',
        body: `${title} — tanggal kedaluwarsa hari ini.`
      }
    ];

    const promoAt = promoReminderDate(item);
    if (promoAt) {
      entries.push({
        kind: 'promo',
        date: item.expiryDate,
        at: promoAt,
        notificationTitle: 'Waktunya Ajukan Promo Produk',
        body: `${title} — batas pengajuan promo sebelum expired ${item.expiryDate}.`
      });
    }

    for (const entry of entries) {
      const at = entry.at || localDateAtEight(entry.date);
      if (!at || at.getTime() <= now || at.getTime() > horizon) continue;

      desired.push({
        id: stableNotificationId(item.id, entry.kind),
        title: entry.notificationTitle,
        body: entry.body,
        channelId: CHANNEL_ID,
        foreground: true,
        schedule: {
          at,
          allowWhileIdle: true
        },
        isExactNotification: exactAllowed
      });
    }
  }

  desired.sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());
  const selected = desired.slice(0, MAX_FUTURE_NOTIFICATIONS);

  // Only cancel notifications previously registered by this Naga scheduler.
  const ownedIds = readOwnedIds();
  if (ownedIds.length) {
    const pending = await LocalNotifications.getPending();
    const ownedPending = pending.notifications
      .filter(notification => ownedIds.includes(notification.id))
      .map(notification => ({ id: notification.id }));

    if (ownedPending.length) {
      await LocalNotifications.cancel({ notifications: ownedPending });
    }
  }

  if (selected.length) {
    const result = await LocalNotifications.schedule({
      notifications: selected
    });
    localStorage.setItem(
      OWNED_IDS_KEY,
      JSON.stringify(selected.map(notification => notification.id))
    );

    return {
      scheduled: selected.length,
      skipped: false,
      exact: exactAllowed,
      warning: result.warning || null,
      truncated: desired.length > selected.length
    };
  }

  localStorage.setItem(OWNED_IDS_KEY, JSON.stringify([]));
  return {
    scheduled: 0,
    skipped: false,
    exact: exactAllowed,
    truncated: false
  };
}

async function sendTestNotification() {
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== 'granted') {
    throw new Error('Izin notifikasi belum diberikan.');
  }

  await ensureNotificationChannel();
  const result = await LocalNotifications.schedule({
    notifications: [{
      id: 2147000000,
      title: 'Tes Notifikasi Exp Management',
      body: 'Jika pesan ini muncul, notifikasi lokal aplikasi sudah berfungsi.',
      channelId: CHANNEL_ID,
      foreground: true,
      schedule: { at: new Date(Date.now() + 10000) },
      isExactNotification: false
    }]
  });

  return result;
}

window.NagaNotifications = {
  schedule: scheduleProductNotifications,
  test: sendTestNotification
};

// Every authenticated device receives the same shared schedule and prepares its own local alerts.
let sharedScheduleSignature = '';
window.addEventListener('naga:shared-calendar', event => {
  const items = event.detail?.items;
  if (!Array.isArray(items)) return;
  const signature = items
    .map(item => [item.id, item.title, item.category, item.actionDate, item.expiryDate, item.done ? '1' : '0'].join('|'))
    .sort()
    .join('~');
  if (signature === sharedScheduleSignature) return;
  sharedScheduleSignature = signature;
  scheduleProductNotifications(items, { requestPermission: false })
    .catch(error => console.warn('Gagal memperbarui notifikasi kalender bersama:', error));

  if (localStorage.getItem(LOCAL_CALENDAR_SYNC_ENABLED_KEY) === '1') {
    syncSharedEventsToDeviceCalendar(items)
      .catch(error => console.warn('Gagal memperbarui kalender perangkat:', error));
  }
});
 
