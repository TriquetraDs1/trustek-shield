import { restStore, type Store } from "../../supabase/functions/_shared/store.ts";

/** Database access for scheduled scripts, from SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. */
export function storeFromEnv(): Store | undefined {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? restStore(fetch, url, key) : undefined;
}

export const arg = (name: string, fallback: string) => {
  const args = process.argv.slice(2);
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
