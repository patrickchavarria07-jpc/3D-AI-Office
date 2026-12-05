const openingHour = 9;
const periodMinutes = 180;
const periods = ['morning', 'midday', 'afternoon'];
const minutesPerSecond = 2;
export const dayMinutes = 720;
export const officeDaySeconds = dayMinutes / minutesPerSecond;
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export function officeWeekday(day) {
  return weekdays[(day - 1) % weekdays.length];
}

export function officeClock(seconds) {
  const elapsedMinutes = Math.floor(seconds * minutesPerSecond);
  const withinDay = elapsedMinutes % dayMinutes;
  const day = Math.floor(elapsedMinutes / dayMinutes) + 1;
  const scheduleIndex = Math.min(periods.length - 1, Math.floor(withinDay / periodMinutes));
  const periodIndex = (day - 1) * periods.length + scheduleIndex;
  const period = periods[scheduleIndex];
  const minuteOfDay = openingHour * 60 + withinDay;
  return { day, period, periodIndex, minuteOfDay };
}
