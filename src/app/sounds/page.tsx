"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { useDrawSettings } from "@/lib/settings";
import { builtinOptions, DEFAULT_SLOTS, previewSlot, SLOTS, type SlotConfig, type SlotKey } from "@/lib/sound";
import { useSoundLibrary } from "@/lib/useSoundLibrary";
import type { Sound } from "@/lib/types";

const MAX_MB = 4;

export default function SoundsPage() {
  const { settings, update } = useDrawSettings();
  const { sounds, error, reload } = useSoundLibrary(settings.sounds);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const setSlot = (key: SlotKey, p: Partial<SlotConfig>) =>
    update({ sounds: { ...settings.sounds, [key]: { ...settings.sounds[key], ...p } } });

  const tooBig = (f: File) => {
    if (f.size <= MAX_MB * 1024 * 1024) return false;
    alert(`ไฟล์ใหญ่เกิน ${MAX_MB}MB`);
    return true;
  };

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const upload = () => {
    if (!file || tooBig(file)) return;
    const fd = new FormData();
    fd.set("name", name.trim() || file.name.replace(/\.[^.]+$/, ""));
    fd.set("file", file);
    void run(async () => {
      await api("/api/sounds", { method: "POST", body: fd });
      setName("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
    });
  };

  const rename = (s: Sound, v: string) => {
    const n = v.trim();
    if (!n || n === s.name) return;
    const fd = new FormData();
    fd.set("name", n);
    void run(() => api(`/api/sounds/${s.id}`, { method: "PUT", body: fd }));
  };

  const replace = (s: Sound, f: File | undefined) => {
    if (!f || tooBig(f)) return;
    const fd = new FormData();
    fd.set("file", f);
    void run(() => api(`/api/sounds/${s.id}`, { method: "PUT", body: fd }));
  };

  const remove = (s: Sound) => {
    if (!confirm(`ลบเสียง "${s.name}"? จังหวะที่ใช้เสียงนี้จะกลับไปใช้เสียงในตัว`)) return;
    const used = SLOTS.filter((x) => settings.sounds[x.key].source === s.id);
    void run(async () => {
      await api(`/api/sounds/${s.id}`, { method: "DELETE" });
      if (used.length) {
        const next = { ...settings.sounds };
        for (const x of used) next[x.key] = { ...next[x.key], source: DEFAULT_SLOTS[x.key].source };
        update({ sounds: next });
      }
    });
  };

  const toggle = (s: Sound) => {
    audio.current?.pause();
    if (playing === s.id) return setPlaying(null);
    const a = new Audio(s.url);
    a.volume = settings.volume;
    a.onended = () => setPlaying(null);
    audio.current = a;
    setPlaying(s.id);
    a.play().catch(() => setPlaying(null));
  };

  return (
    <div className="relative z-10 flex w-full flex-col gap-6 px-4 pb-8">
      <h1 className="text-2xl font-bold">🔊 เสียง</h1>
      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3 text-snow">{error}</div>}

      <section className="glass flex flex-col gap-3 rounded-2xl p-4">
        <h2 className="text-lg font-semibold">
          เสียงแต่ละจังหวะ <span className="text-sm font-normal text-white/50">(จำไว้ในเบราว์เซอร์เครื่องนี้)</span>
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-white/60">
              <tr>
                <th className="px-3 py-2">จังหวะ</th>
                <th className="px-3 py-2">เสียง</th>
                <th className="min-w-[180px] px-3 py-2">ความดัง</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {SLOTS.map((slot) => {
                const c = settings.sounds[slot.key];
                const builtins = builtinOptions(slot.key);
                const missing =
                  c.source !== "none" && !builtins.some((b) => b.id === c.source) && !sounds.some((s) => s.id === c.source);
                return (
                  <tr key={slot.key} className="border-t border-white/5">
                    <td className="px-3 py-2">
                      <div className="font-medium">{slot.label}</div>
                      <div className="text-xs text-white/50">{slot.hint}</div>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`เสียง ${slot.label}`}
                        className="input w-auto min-w-[200px] [&_optgroup]:bg-panel [&_option]:bg-panel"
                        value={c.source}
                        onChange={(e) => setSlot(slot.key, { source: e.target.value })}
                      >
                        <option value="none">🔇 ปิดเสียง</option>
                        <optgroup label="เสียงในตัว">
                          {builtins.map((b) => (
                            <option key={b.id} value={b.id}>
                              🎵 {b.label}
                            </option>
                          ))}
                        </optgroup>
                        {sounds.length > 0 && (
                          <optgroup label="เสียงที่อัปโหลด">
                            {sounds.map((s) => (
                              <option key={s.id} value={s.id}>
                                📁 {s.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {missing && <option value={c.source}>(ไม่พบไฟล์)</option>}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          aria-label={`ความดัง ${slot.label}`}
                          className="w-full accent-amber-400"
                          min={0}
                          max={1}
                          step={0.05}
                          value={c.volume}
                          onChange={(e) => setSlot(slot.key, { volume: Number(e.target.value) })}
                        />
                        <span className="w-10 text-right tabular-nums text-white/70">{Math.round(c.volume * 100)}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button className="btn-ghost" onClick={() => previewSlot(slot.key)} disabled={c.source === "none"}>
                        ▶ ลองฟัง
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div>
          <button className="btn-ghost text-sm" onClick={() => update({ sounds: DEFAULT_SLOTS })}>
            คืนค่าเสียงเริ่มต้น
          </button>
        </div>
      </section>

      <section className="glass flex flex-col gap-3 rounded-2xl p-4">
        <h2 className="text-lg font-semibold">คลังเสียง</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input w-60" placeholder="ชื่อเสียง (ไม่ใส่ = ใช้ชื่อไฟล์)" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="text-sm file:mr-2 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <button className="btn-gold" onClick={upload} disabled={!file || busy}>
            {busy ? "กำลังอัปโหลด..." : "⬆️ อัปโหลด"}
          </button>
          <span className="text-xs text-white/50">mp3 / wav / ogg ไม่เกิน {MAX_MB}MB</span>
        </div>
        <table className="w-full text-left text-sm">
          <tbody>
            {sounds.length === 0 && (
              <tr>
                <td className="px-3 py-6 text-center text-white/50">ยังไม่มีเสียงที่อัปโหลด</td>
              </tr>
            )}
            {sounds.map((s) => (
              <tr key={s.id} className="border-t border-white/5">
                <td className="w-12 px-3 py-2">
                  <button className="btn-ghost" onClick={() => toggle(s)} aria-label={`เล่น ${s.name}`}>
                    {playing === s.id ? "⏹" : "▶"}
                  </button>
                </td>
                <td className="px-3 py-2">
                  <input
                    key={s.name}
                    className="input"
                    aria-label="ชื่อเสียง"
                    defaultValue={s.name}
                    onBlur={(e) => rename(s, e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                </td>
                <td className="px-3 py-2 text-xs text-white/50">
                  {SLOTS.filter((x) => settings.sounds[x.key].source === s.id)
                    .map((x) => x.label)
                    .join(", ") || "—"}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <label className="btn-ghost mr-2 cursor-pointer">
                    🔁 เปลี่ยนไฟล์
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        replace(s, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button className="btn-danger" onClick={() => remove(s)}>
                    ลบ
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
