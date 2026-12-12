import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { configureSounds, type SlotConfig, type SlotKey } from "./sound";
import type { Sound } from "./types";

/** โหลดคลังเสียงที่อัปโหลด และส่งการตั้งค่าเสียงแต่ละจังหวะให้ตัวเล่นเสียง */
export function useSoundLibrary(slots: Record<SlotKey, SlotConfig>) {
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [error, setError] = useState("");
  const reload = useCallback(
    () =>
      api<Sound[]>("/api/sounds")
        .then((s) => {
          setSounds(s);
          setError("");
        })
        .catch((e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    configureSounds(slots, Object.fromEntries(sounds.map((s) => [s.id, s.url])));
  }, [slots, sounds]);
  return { sounds, error, reload };
}
