
import { CapacitorCalendar } from '@capgo/capacitor-calendar';
import { LocalNotifications } from '@capacitor/local-notifications';

async function readCalendarEvents() {
  const permission =
    await CapacitorCalendar.requestReadOnlyCalendarAccess();

  if (permission.result !== 'granted') {
    throw new Error('Izin kalender belum diberikan.');
  }

  const from = new Date(2025, 0, 1).getTime();
  const to = new Date(2035, 0, 1).getTime();

  const { result } =
    await CapacitorCalendar.listEventsInRange({ from, to });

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

async function scheduleProductNotifications(items) {
    const permission = await LocalNotifications.requestPermissions();

      if (permission.display !== 'granted') {
          throw new Error('Izin notifikasi belum diberikan.');
            }

              await LocalNotifications.cancel({
                  notifications: (await LocalNotifications.getPending()).notifications
                    });

                      const notifications = [];
                        let id = 1;

                          for (const item of items) {
                              if (item.actionDate) {
                                    notifications.push({
                                            id: id++,
                                                    title: 'Pengingat Produk Naga Swalayan',
                                                            body: item.title + ' - Jadwal tindakan produk hari ini.',
                                                                    schedule: {
                                                                              at: new Date(item.actionDate + 'T08:00:00')
                                                                                      }
                                                                                            });
                                                                                                }

                                                                                                    if (item.expiryDate) {
                                                                                                          notifications.push({
                                                                                                                  id: id++,
                                                                                                                          title: 'Peringatan Produk Kedaluwarsa',
                                                                                                                                  body: item.title + ' - Tanggal kedaluwarsa hari ini.',
                                                                                                                                          schedule: {
                                                                                                                                                    at: new Date(item.expiryDate + 'T08:00:00')
                                                                                                                                                            }
                                                                                                                                                                  });
                                                                                                                                                                      }
                                                                                                                                                                        }

                                                                                                                                                                          if (notifications.length) {
                                                                                                                                                                              await LocalNotifications.schedule({ notifications });
                                                                                                                                                                                }
                                                                                                                                                                                }

                                                                                                                                                                                window.NagaNotifications = {
                                                                                                                                                                                  schedule: scheduleProductNotifications
                                                                                                                                                                                  };