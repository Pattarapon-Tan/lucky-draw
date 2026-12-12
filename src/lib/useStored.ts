import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const notify = () => listeners.forEach((l) => l());

/** ค่าที่จำไว้ใน localStorage */
export function useStoredString(key: string, initial: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) ?? initial,
    () => initial,
  );
  const set = useCallback(
    (v: string) => {
      localStorage.setItem(key, v);
      notify();
    },
    [key],
  );
  return [value, set] as const;
}

export function useStoredBool(key: string, initial: boolean) {
  const [v, set] = useStoredString(key, initial ? "1" : "0");
  return [v === "1", useCallback((b: boolean) => set(b ? "1" : "0"), [set])] as const;
}
