/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://abcd.supabase.co (public). */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable/anon key (public — protected by RLS). Never the service-role key. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Older name for the publishable key; accepted for compatibility. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Optional canonical site URL used in email links, e.g. https://pettipos.example.com */
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
