interface GroupsEnv {
  DEV: boolean;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export function supabaseConfig(env: Omit<GroupsEnv, 'DEV'> = import.meta.env) {
  const url = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

/**
 * Whether the app offers groups at all. The dev server has them without a Supabase project, on
 * the fake server in localStorage. Off, every address opens the quick split wizard.
 */
export function groupsEnabled(env: GroupsEnv = import.meta.env): boolean {
  return env.DEV || supabaseConfig(env) !== null;
}
