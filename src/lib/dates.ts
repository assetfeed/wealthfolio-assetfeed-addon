const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-12-15` -> `15 Dec 2026`. Pure string work, so no time zone can shift the day. */
export function formatDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return iso;
  return `${Number(match[3])} ${MONTHS[month - 1]} ${match[1]}`;
}

/** Two dates as one range, `12 Dec - 14 Dec 2026` style, with the year once when it is shared. */
export function formatDayRange(from: string, to: string): string {
  if (from === to) return formatDay(from);
  const a = formatDay(from);
  const b = formatDay(to);
  const yearA = a.slice(-4);
  const yearB = b.slice(-4);
  return yearA === yearB ? `${a.slice(0, -5)} - ${b}` : `${a} - ${b}`;
}

/** Moment of the last update, in the user's local time, with the date spelled out. */
export function formatMoment(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
