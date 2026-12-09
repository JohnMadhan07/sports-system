import { useSyncExternalStore } from "react";

/**
 * App-wide count of work in flight (API calls, lazy page chunks). The global
 * neon loader shows whenever it is above zero.
 */
let count = 0;
let settled = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function beginPending(): () => void {
  count++;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    count--;
    if (count === 0) settled = true;
    emit();
  };
}

export function usePendingCount() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => count,
  );
}

/** True once the first load (session check, first page) has finished. */
export const hasSettled = () => settled;
