import { officeWeekday } from './scene/office-clock.js';

// Sync standups happen at random times instead of on a button press. Each
// office day gets one to three syncs spread through working hours, at least
// two office hours apart. Fridays stop early so the sync never collides with
// Show & Tell at 3:00 PM. Times are minutes since midnight (9:00 AM = 540).
export const syncWindow = { start: 9 * 60 + 30, end: 18 * 60, fridayEnd: 14 * 60 + 30 };
export const syncGap = 120;
export const syncRetry = 25;

export function syncWindowEnd(day) {
  return officeWeekday(day) === 'Friday' ? syncWindow.fridayEnd : syncWindow.end;
}

export function planSyncTimes(day, random = Math.random) {
  const end = syncWindowEnd(day);
  const count = 1 + Math.floor(random() * 3);
  const times = [];
  for (let attempt = 0; attempt < 30 && times.length < count; attempt++) {
    const minute = Math.floor(syncWindow.start + random() * (end - syncWindow.start));
    if (times.every((other) => Math.abs(other - minute) >= syncGap)) times.push(minute);
  }
  return times.sort((a, b) => a - b);
}

// Track today's plan and report when a sync is due. If the office can't hold
// one right then (everyone is busy, or a sync is already running), try again
// a little later the same day.
export function createSyncScheduler(random = Math.random) {
  let day = 0;
  let times = [];
  return {
    // Returns true when a sync should be attempted at this minute.
    due(clockDay, minuteOfDay) {
      if (clockDay !== day) {
        day = clockDay;
        times = planSyncTimes(day, random);
      }
      if (!times.length || minuteOfDay < times[0]) return false;
      times.shift();
      return true;
    },
    // Call when a due sync couldn't start, to reschedule it later today.
    retry(minuteOfDay) {
      const next = minuteOfDay + syncRetry;
      if (next > syncWindowEnd(day)) return;
      times = [...times, next].sort((a, b) => a - b);
    },
    get upcoming() {
      return times.slice();
    },
  };
}
