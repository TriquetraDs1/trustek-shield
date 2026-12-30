/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL that receives feedback form submissions as a JSON POST (e.g. a Formspree endpoint). */
  readonly VITE_FEEDBACK_ENDPOINT?: string;
  /** Supabase project URL. When set, Website check calls the deployed scan-url function. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase anon (public) key, sent as the apikey header. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Public address of the site, used in share links (defaults to the current address). */
  readonly VITE_SITE_URL?: string;
  /** Business details for the About page and footer. Empty ones are hidden. */
  readonly VITE_OWNER_NAME?: string;
  readonly VITE_CONTACT_EMAIL?: string;
  readonly VITE_BUSINESS_ADDRESS?: string;
  readonly VITE_UDYAM_NUMBER?: string;
  readonly VITE_DPIIT_NUMBER?: string;
  readonly VITE_GRIEVANCE_OFFICER?: string;
  readonly VITE_GRIEVANCE_EMAIL?: string;
  /** Bot usernames/numbers shown on the site once the bots are set up. */
  readonly VITE_TELEGRAM_BOT?: string;
  readonly VITE_WHATSAPP_NUMBER?: string;
  /** Public status page (e.g. UptimeRobot). */
  readonly VITE_STATUS_PAGE_URL?: string;
  /** Cloudflare Web Analytics token (cookie-free). */
  readonly VITE_CF_ANALYTICS_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Set by selfHostedOcr in vite.config.ts. */
declare const __OCR_VERSION__: string;
