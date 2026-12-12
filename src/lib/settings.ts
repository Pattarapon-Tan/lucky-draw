import { useCallback, useMemo } from "react";
import { useStoredString } from "./useStored";

export type DrawSettings = {
  deptSeconds: number; // เวลาหมุนแผนกทั้งหมด
  nameSeconds: number; // เวลาหมุนชื่อหลังแผนกหยุด
  slowSeconds: number; // ช่วงชะลอก่อนหยุด
  fastMs: number; // ความเร็วตอนหมุนเร็ว (ms ต่อรอบ)
  slowMs: number; // ความช้าก่อนหยุด (ms ต่อรอบ)
  volume: number; // 0-1
};

export const DEFAULT_SETTINGS: DrawSettings = {
  deptSeconds: 5,
  nameSeconds: 6,
  slowSeconds: 3,
  fastMs: 50,
  slowMs: 550,
  volume: 0.8,
};

/** ตั้งค่าการสุ่ม เก็บใน localStorage */
export function useDrawSettings() {
  const [raw, setRaw] = useStoredString("ld_settings", "");
  const settings = useMemo<DrawSettings>(() => {
    try {
      return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }, [raw]);
  const update = useCallback(
    (patch: Partial<DrawSettings>) => setRaw(JSON.stringify({ ...settings, ...patch })),
    [settings, setRaw],
  );
  const reset = useCallback(() => setRaw(JSON.stringify(DEFAULT_SETTINGS)), [setRaw]);
  return { settings, update, reset };
}
