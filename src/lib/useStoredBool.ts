import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

/** ค่า true/false ที่จำไว้ใน localStorage */
export function useStoredBool(key: string, initial: boolean) {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const s = localStorage.getItem(key);
      return s === null ? initial : s === "1";
    },
    () => initial,
  );
  const set = useCallback(
    (v: boolean) => {
      localStorage.setItem(key, v ? "1" : "0");
      listeners.forEach((l) => l());
    },
    [key],
  );
  return [value, set] as const;
}
