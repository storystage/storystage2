/**
 * WP11.5's switch: where the browser version's AAC encoder worker is (decision 0094). Its own
 * module, with no imports, so the studio turns the fallback on as it starts without bringing the
 * film export, and Mediabunny, into its first download (`@storystage/export/aac-worker`). The
 * encoder itself, and the check that its worker starts, are `aac-fallback.ts`.
 */
let url: string | null = null;

/**
 * Turns the fallback on, with the URL of the worker file. Only the browser version calls it, as
 * it starts. Someone who puts their own build of the file in its place has it used from the next
 * page load.
 */
export function enableAacFallback(worker: string | URL): void {
  url = String(worker);
}

/** The worker file, or null when the fallback is off (the apps, and tests). */
export const aacWorkerUrl = (): string | null => url;
