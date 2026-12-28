import { afterEach, describe, expect, it, vi } from 'vitest';
import { dateLabel, timeAgo } from './dates';
import { asLocalDate } from './ids';

const today = asLocalDate('2026-11-19');

describe('dateLabel', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['America/Los_Angeles', 'Asia/Singapore'],
    ['Asia/Singapore', 'America/Los_Angeles'],
    ['Pacific/Kiritimati', 'Pacific/Pago_Pago'],
  ])('keeps the day when the phone lands in another time zone: %s to %s', async (from, to) => {
    vi.stubEnv('TZ', from);
    vi.resetModules();
    const opened = await import('./dates');
    opened.dateLabel(asLocalDate('2026-11-16'), today);

    vi.stubEnv('TZ', to);

    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(to);
    expect(opened.dateLabel(asLocalDate('2026-11-16'), today)).toBe('Mon 16 Nov');
    expect(opened.dateLabel(asLocalDate('2025-12-31'), today)).toBe('Wed 31 Dec 2025');
    expect(opened.dateLabel(asLocalDate('2026-11-18'), today)).toBe('Yesterday');
  });

  it('names today and yesterday, and spells out other days', () => {
    expect(dateLabel(today, today)).toBe('Today');
    expect(dateLabel(asLocalDate('2026-11-18'), today)).toBe('Yesterday');
    expect(dateLabel(asLocalDate('2026-11-16'), today)).toBe('Mon 16 Nov');
    expect(dateLabel(asLocalDate('2025-12-31'), today)).toBe('Wed 31 Dec 2025');
  });

  it('reuses its date formats, which are slow to build', () => {
    const build = vi.spyOn(Intl, 'DateTimeFormat');

    dateLabel(asLocalDate('2026-11-16'), today);
    dateLabel(asLocalDate('2025-12-31'), today);

    expect(build).not.toHaveBeenCalled();
    build.mockRestore();
  });

  it('knows yesterday across a month end', () => {
    expect(dateLabel(asLocalDate('2026-11-30'), asLocalDate('2026-12-01'))).toBe('Yesterday');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-11-19T12:00:00Z');

  it('rounds down to the largest unit that fits', () => {
    expect(timeAgo('2026-11-19T11:59:30Z', now)).toBe('just now');
    expect(timeAgo('2026-11-19T11:55:00Z', now)).toBe('5 min ago');
    expect(timeAgo('2026-11-19T09:00:00Z', now)).toBe('3 h ago');
    expect(timeAgo('2026-11-18T09:00:00Z', now)).toBe('yesterday');
    expect(timeAgo('2026-11-15T12:00:00Z', now)).toBe('4 days ago');
  });
});
