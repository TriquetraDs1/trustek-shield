import { lazy, type ComponentType } from "react";

const KEY = "trustek_reloaded";
/** One reload by itself in this long. A second failure sooner than that shows a message with a button instead. */
const REST = 5 * 60 * 1000;

/**
 * An update to the site removes the old files, so a tab opened before it can't load its next page. A reload fetches
 * the new ones. What was pasted is in the tab's history entry, which a reload keeps.
 * Returns whether a reload is on its way. It never loops: without a note of the last reload it doesn't reload at all.
 */
export async function reloadForUpdate(reload = () => window.location.reload()): Promise<boolean> {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < REST) return false;
    // With no connection a reload would only swap this page for the offline one.
    const site = await fetch("/", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!site.ok) return false;
    const now = String(Date.now());
    sessionStorage.setItem(KEY, now);
    if (sessionStorage.getItem(KEY) !== now) return false;
  } catch {
    return false; // Offline, or this browser keeps no notes.
  }
  reload();
  return true;
}

/** Like React's `lazy`, but a page whose file is gone after an update reloads once. If that doesn't help, <LoadGuard> shows. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the same type React gives `lazy`
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>, reload?: () => void) {
  return lazy(() =>
    load().catch(async (error: unknown) => {
      if (await reloadForUpdate(reload)) return new Promise<never>(() => undefined); // Keep showing "loading" until the reload.
      throw error;
    }),
  );
}
