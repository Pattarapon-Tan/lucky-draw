import { useCallback, useMemo } from "react";
import { DEFAULT_SLOTS, type SlotConfig, type SlotKey } from "./sound";
import { useStoredString } from "./useStored";

export type DrawSettings = {
  deptSeconds: number; // เวลาหมุนแผนกทั้งหมด
  nameSeconds: number; // เวลาหมุนชื่อหลังแผนกหยุด
  slowItems: number; // จำนวนรายการที่ค่อย ๆ ช้าลงก่อนแสดงรายการจริง
  fastMs: number; // ความเร็วตอนหมุนเร็ว (ms ต่อรอบ)
  slowMs: number; // ความช้าก่อนหยุด (ms ต่อรอบ)
  revealGapMs: number; // สุ่มหลายคน: ระยะห่างการหยุดของแต่ละช่อง
  volume: number; // 0-1
  sounds: Record<SlotKey, SlotConfig>; // เสียงแต่ละจังหวะ
};

export const DEFAULT_SETTINGS: DrawSettings = {
  deptSeconds: 5,
  nameSeconds: 6,
  slowItems: 8,
  fastMs: 50,
  slowMs: 550,
  revealGapMs: 300,
  volume: 0.8,
  sounds: DEFAULT_SLOTS,
};

/** ตั้งค่าการสุ่ม เก็บใน localStorage */
export function useDrawSettings() {
  const [raw, setRaw] = useStoredString("ld_settings", "");
  const settings = useMemo<DrawSettings>(() => {
    try {
      const saved = raw ? JSON.parse(raw) : {};
      return { ...DEFAULT_SETTINGS, ...saved, sounds: { ...DEFAULT_SLOTS, ...saved.sounds } };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }, [raw]);
  const update = useCallback(
    (patch: Partial<DrawSettings>) => setRaw(JSON.stringify({ ...settings, ...patch })),
    [settings, setRaw],
  );
  /** คืนค่าเริ่มต้นของการหมุน (ไม่แตะการตั้งค่าเสียงแต่ละจังหวะ) */
  const reset = useCallback(
    () => setRaw(JSON.stringify({ ...DEFAULT_SETTINGS, sounds: settings.sounds })),
    [setRaw, settings.sounds],
  );
  return { settings, update, reset };
}
