/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Both set: groups sync through Supabase. Either missing: groups are off, or on the fake server in dev. */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_API_URL?: string;
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
