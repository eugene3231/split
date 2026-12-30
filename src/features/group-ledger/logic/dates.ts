import type { LocalDate } from '@features/group-ledger/domain/types';

// A calendar day has no time zone. Read and written in UTC, it stays the same day when the phone
// lands in another zone with the app open.
const DAY_AND_MONTH = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
} as const;
const thisYearFormat = new Intl.DateTimeFormat('en-GB', DAY_AND_MONTH);
const otherYearFormat = new Intl.DateTimeFormat('en-GB', { ...DAY_AND_MONTH, year: 'numeric' });

/** "Today", "Yesterday", "Mon 17 Nov", or "Mon 17 Nov 2025" in another year. */
export function dateLabel(date: LocalDate, today: LocalDate): string {
  if (date === today) return 'Today';
  if (date === shiftDays(today, -1)) return 'Yesterday';
  const day = parseDay(date);
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? thisYearFormat : otherYearFormat).format(day).replace(',', '');
}

/** "just now", "5 min ago", "2 h ago", "3 days ago" from an ISO time. */
export function timeAgo(iso: string, now: Date): string {
  const seconds = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86400);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function parseDay(date: LocalDate): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function shiftDays(date: LocalDate, days: number): string {
  const shifted = parseDay(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}
