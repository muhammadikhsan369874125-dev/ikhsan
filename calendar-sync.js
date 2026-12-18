import { CapacitorCalendar } from '@capgo/capacitor-calendar';
import { LocalNotifications } from '@capacitor/local-notifications';

const CHANNEL_ID = 'naga-alerts-v251';
const OWNED_IDS_KEY = 'naga-notification-ids-v251';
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

  return result.map(event => ({
    id: String(event.id),
    title: event.title || '',
    description: event.description || '',
    startDate: event.startDate,
    endDate: event.endDate,
    url: event.url || '',
    calendarId: event.calendarId || ''
  }));
}

window.NagaCalendar = { readCalendarEvents };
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
    name: 'Pengingat Produk Naga Swalayan',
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

    for (const entry of entries) {
      const at = localDateAtEight(entry.date);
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
      title: 'Tes Notifikasi Naga Swalayan',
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
 
