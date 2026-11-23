/** The next time it is `hour`:00: today when that is still ahead, otherwise tomorrow. */
export function nextMorning(hour = 9, from = new Date()) {
  const morning = new Date(from);
  morning.setHours(hour, 0, 0, 0);
  if (morning.getTime() <= from.getTime()) morning.setDate(morning.getDate() + 1);
  return morning.getTime();
}
