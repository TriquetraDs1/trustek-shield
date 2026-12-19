/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL that receives feedback form submissions as a JSON POST (e.g. a Formspree endpoint). */
  readonly VITE_FEEDBACK_ENDPOINT?: string;
  /** Supabase project URL. When set, Website check calls the deployed scan-url function. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase anon (public) key, sent as the apikey header. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
