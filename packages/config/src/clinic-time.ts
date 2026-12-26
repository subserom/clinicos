const baghdadCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Baghdad',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function baghdadDay(now = new Date()): string {
  return baghdadCalendar.format(now);
}
export function addDays(day: string, offset: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00+03:00`);
}
export function isOpenDay(day: string, workdays: number[], holidays: string[]): boolean {
  return workdays.includes(new Date(`${day}T12:00:00Z`).getUTCDay()) && !holidays.includes(day);
}
