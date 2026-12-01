import { useSyncExternalStore } from 'react';

let message: { id: number; text: string } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();

export function toast(text: string) {
  message = { id: Date.now(), text };
  subs.forEach((s) => s());
  clearTimeout(timer);
  timer = setTimeout(() => {
    message = null;
    subs.forEach((s) => s());
  }, 2600);
}

export function useToast() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => message,
  );
}
