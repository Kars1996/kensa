/** The next 09:00: today when it is still early, otherwise tomorrow. */
export function nextMorning(from = new Date()) {
  const morning = new Date(from);
  morning.setHours(9, 0, 0, 0);
  if (morning.getTime() <= from.getTime()) morning.setDate(morning.getDate() + 1);
  return morning.getTime();
}
