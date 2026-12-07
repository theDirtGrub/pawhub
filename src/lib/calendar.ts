// Calendar sync for appointments. Uses expo-calendar's stable ("legacy") API.
//
// TURNED OFF for now (CALENDAR_SYNC = false): the owner uses Proton Calendar and
// testers use Gmail, so writing to the phone's main (Samsung/Google) calendar is
// wrong for both. The owner will choose how to connect calendars later; until
// then appointments live only in PawHub. unsyncAppointment() still removes
// events an earlier build created.
import * as Calendar from 'expo-calendar/legacy';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';
import { Alert } from './alert';
import { Appointment, ID, Pet } from '../store/types';

// appointmentId -> event id in THIS phone's calendar. Device-local on purpose:
// appointments sync between phones, calendar event ids don't.
const MAP_KEY = 'pawhub-calendar-map';
function readMap(): Record<ID, string> {
  try {
    return JSON.parse(Storage.getItemSync(MAP_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function writeMap(m: Record<ID, string>) {
  Storage.setItemSync(MAP_KEY, JSON.stringify(m));
}
export const CALENDAR_SYNC = false;

export const isOnPhoneCalendar = (apptId: ID) => !!readMap()[apptId];

async function ensurePermission() {
  const { granted } = await Calendar.requestCalendarPermissionsAsync();
  if (!granted) Alert.alert('Calendar access needed', 'Allow calendar access for PawHub in Settings to sync appointments.');
  return granted;
}

async function findWritableCalendarId(): Promise<string | null> {
  if (Platform.OS === 'ios') {
    try {
      return (await Calendar.getDefaultCalendarAsync()).id;
    } catch {
      /* fall through */
    }
  }
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable = cals.filter((c) => c.allowsModifications);
  const pick =
    writable.find((c) => c.isPrimary) ??
    writable.find((c) => c.accessLevel === Calendar.CalendarAccessLevel.OWNER && c.source?.type === 'com.google') ??
    writable.find((c) => c.accessLevel === Calendar.CalendarAccessLevel.OWNER) ??
    writable[0];
  if (pick) return pick.id;

  // No usable calendar (rare): create a local one on the device.
  return Calendar.createCalendarAsync({
    title: 'PawHub',
    color: '#F2994A',
    entityType: Calendar.EntityTypes.EVENT,
    name: 'PawHub',
    ownerAccount: 'PawHub',
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
    source: { isLocalAccount: true, name: 'PawHub', type: Calendar.SourceType.LOCAL },
  });
}

function eventDetails(appt: Appointment, pet: Pet) {
  const start = new Date(appt.start);
  const end = new Date(start.getTime() + appt.durationMinutes * 60_000);
  return {
    title: `${pet.name}: ${appt.title}`,
    startDate: start,
    endDate: end,
    location: appt.location,
    notes: appt.notes ? `${appt.notes}\n\nAdded by PawHub` : 'Added by PawHub',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    alarms: [{ relativeOffset: -24 * 60 }, { relativeOffset: -60 }], // day before + 1 hour before
  };
}

/** Creates or updates this phone's calendar event. Returns true if synced. */
export async function syncAppointment(appt: Appointment, pet: Pet): Promise<boolean> {
  if (!CALENDAR_SYNC) return false;
  if (Platform.OS === 'web') {
    Alert.alert('Not available on web', 'Calendar sync works on the phone app.');
    return false;
  }
  if (!(await ensurePermission())) return false;
  const details = eventDetails(appt, pet);
  const map = readMap();
  const existing = map[appt.id];
  if (existing) {
    try {
      await Calendar.updateEventAsync(existing, details);
      return true;
    } catch {
      // Event was deleted from the calendar: create a fresh one below.
    }
  }
  const calendarId = await findWritableCalendarId();
  if (!calendarId) return false;
  map[appt.id] = await Calendar.createEventAsync(calendarId, details);
  writeMap(map);
  return true;
}

export async function unsyncAppointment(apptId: ID) {
  const map = readMap();
  const eventId = map[apptId];
  if (!eventId || Platform.OS === 'web') return;
  delete map[apptId];
  writeMap(map);
  try {
    if (await ensurePermission()) await Calendar.deleteEventAsync(eventId);
  } catch {
    // already gone from the calendar
  }
}
