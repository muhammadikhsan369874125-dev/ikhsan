
import { CapacitorCalendar } from '@capgo/capacitor-calendar';

async function readCalendarEvents() {
  const permission =
    await CapacitorCalendar.requestReadOnlyCalendarAccess();

  if (permission.result !== 'granted') {
    throw new Error(
      'Izin membaca kalender belum diberikan. Izinkan akses kalender di HP.'
    );
  }

  const from = new Date(2025, 0, 1).getTime();
  const to = new Date(2035, 0, 1).getTime();

  const { result } =
    await CapacitorCalendar.listEventsInRange({
      from,
      to
    });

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

window.NagaCalendar = {
  readCalendarEvents
};
