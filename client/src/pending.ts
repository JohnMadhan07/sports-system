import { useSyncExternalStore } from "react";

/**
 * App-wide count of page-level work in flight (first load, page chunks, a
 * page's initial data). The full-screen neon loader shows while it is above zero.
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

/*
 * In-page actions (saves, filters, admin actions) don't cover the screen.
 * Instead the button the user just pressed gets aria-busy, which index.css
 * turns into a small pulsing arrow, until the calls it started finish.
 */
// Cleared by a timer rather than a timestamp so a window.confirm() between the
// click and the call (which blocks timers) doesn't expire it.
let lastTrigger: HTMLElement | null = null;
let clearTimer: ReturnType<typeof setTimeout> | undefined;
const busyCounts = new WeakMap<HTMLElement, number>();

if (typeof document !== "undefined") {
  const remember = (el: Element | null | undefined) => {
    const btn = el?.closest?.("button");
    if (!(btn instanceof HTMLElement)) return;
    lastTrigger = btn;
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => (lastTrigger = null), 1000);
  };
  document.addEventListener("click", (e) => remember(e.target as Element), true);
  document.addEventListener(
    "submit",
    (e) => remember((e as SubmitEvent).submitter ?? (e.target as HTMLFormElement).querySelector("[type=submit]")),
    true,
  );
}

/** Marks the button just pressed (within about a second) as busy; returns the undo. */
export function markTriggerBusy(): () => void {
  const el = lastTrigger;
  if (!el) return () => {};
  busyCounts.set(el, (busyCounts.get(el) ?? 0) + 1);
  el.setAttribute("aria-busy", "true");
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const n = (busyCounts.get(el) ?? 1) - 1;
    busyCounts.set(el, n);
    if (n <= 0) el.removeAttribute("aria-busy");
  };
}
