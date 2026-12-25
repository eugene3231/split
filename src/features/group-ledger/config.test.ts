import { describe, expect, it } from 'vitest';
import { groupsEnabled, supabaseConfig } from './config';

const url = 'https://x.supabase.co';
const production = { DEV: false };

describe('supabaseConfig', () => {
  it('needs both env vars', () => {
    expect(supabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'key' })).toEqual({
      url,
      anonKey: 'key',
    });
    expect(supabaseConfig({ VITE_SUPABASE_URL: url })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' })).toBeNull();
    expect(supabaseConfig({})).toBeNull();
  });
});

describe('groupsEnabled', () => {
  it('is off in a production build until Supabase is set up', () => {
    expect(groupsEnabled(production)).toBe(false);
    expect(groupsEnabled({ ...production, VITE_SUPABASE_URL: url })).toBe(false);
    expect(
      groupsEnabled({ ...production, VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'key' }),
    ).toBe(true);
  });

  it('is on in local development, with Supabase or without', () => {
    expect(groupsEnabled({ DEV: true })).toBe(true);
  });
});
