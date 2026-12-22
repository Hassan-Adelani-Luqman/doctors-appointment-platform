import { useSyncExternalStore } from "react";

// A shared clock that ticks every 30 seconds while any component uses it
const TICK_MS = 30 * 1000;
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Catch up on subscribe; React re-reads the snapshot afterwards
  now = Date.now();
  timer ??= setInterval(() => {
    now = Date.now();
    listeners.forEach((l) => l());
  }, TICK_MS);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/**
 * The current time in milliseconds, updated every 30 seconds; null while
 * rendering on the server and during hydration, so server and client HTML
 * match. Use it instead of reading the clock during render.
 */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => now,
    () => null
  );
}
