"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SlotText from "@/components/SlotText";
import { api } from "@/lib/api";
import { burst, celebrate } from "@/lib/confetti";
import { fanfare, lock, setSoundEnabled, tick } from "@/lib/sound";
import type { Employee, Winner } from "@/lib/types";
import { useStoredBool } from "@/lib/useStoredBool";

type Phase = "idle" | "loading" | "dept" | "deptLocked" | "name" | "nameLocked" | "full";
type DrawResult = Omit<Winner, "employee"> & { employee: Employee; remaining: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function DrawPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [prize, setPrize] = useState("");
  const [excludeWinners, setExcludeWinners] = useStoredBool("ld_exclude", true);
  const [sound, setSound] = useStoredBool("ld_sound", true);

  const [phase, setPhase] = useState<Phase>("idle");
  const [deptText, setDeptText] = useState("");
  const [nameText, setNameText] = useState("");
  const [spinKey, setSpinKey] = useState(0);
  const [result, setResult] = useState<DrawResult | null>(null);

  const alive = useRef(true);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSoundEnabled(sound), [sound]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    () =>
      Promise.all([api<Employee[]>("/api/employees"), api<Winner[]>("/api/winners")])
        .then(([e, w]) => {
          setEmployees(e);
          setWinners(w);
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoaded(true)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const remaining = useMemo(() => {
    if (!excludeWinners) return employees.length;
    const won = new Set(winners.map((w) => w.employee?.id));
    return employees.filter((e) => !won.has(e.id)).length;
  }, [employees, winners, excludeWinners]);
  const prizeOptions = useMemo(() => [...new Set(winners.map((w) => w.prize).filter(Boolean))] as string[], [winners]);

  /** หมุนสุ่มค่าในรายการ ช้าลงเรื่อย ๆ แล้วหยุดที่ค่าจริง */
  const spin = useCallback(async (set: (v: string) => void, pool: string[], final: string, duration: number) => {
    const start = performance.now();
    let prev = "";
    for (;;) {
      const t = (performance.now() - start) / duration;
      if (t >= 1 || !alive.current) break;
      let next = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1) while (next === prev) next = pool[Math.floor(Math.random() * pool.length)];
      prev = next;
      set(next);
      setSpinKey((k) => k + 1);
      tick();
      await sleep(45 + 380 * t * t * t);
    }
    set(final);
    setSpinKey((k) => k + 1);
  }, []);

  const busy = phase !== "idle" && phase !== "full";

  const draw = useCallback(async () => {
    if (busy) return;
    setError("");
    setResult(null);
    setPhase("loading");
    let res: DrawResult;
    try {
      res = await api<DrawResult>("/api/draw", { method: "POST", json: { prize, excludeWinners } });
    } catch (err) {
      setError((err as Error).message);
      setPhase("idle");
      return;
    }
    const emp = res.employee;

    // ขั้นที่ 1: หมุนแผนก
    const depts = [...new Set(employees.map((e) => e.dept).filter(Boolean))];
    setNameText("");
    setPhase("dept");
    await spin(setDeptText, depts.length ? depts : ["-"], emp.dept || "-", 3200);
    if (!alive.current) return;
    lock();
    burst();
    setPhase("deptLocked");
    await sleep(1500);

    // ขั้นที่ 2: หมุนชื่อ (ใช้ชื่อในแผนกเดียวกันเพื่อเพิ่มความลุ้น)
    const same = employees.filter((e) => e.dept === emp.dept).map((e) => e.name);
    const pool = same.length >= 4 ? same : employees.map((e) => e.name);
    setPhase("name");
    await spin(setNameText, pool, emp.name, 4200);
    if (!alive.current) return;
    lock();
    setPhase("nameLocked");
    await sleep(1300);

    // ขั้นที่ 3: ประกาศผลเต็ม
    setResult(res);
    setPhase("full");
    fanfare();
    celebrate();
    void load();
  }, [busy, prize, excludeWinners, employees, spin, load]);

  const forfeitAndRedraw = async () => {
    if (!result) return;
    try {
      await api(`/api/winners/${result.id}`, { method: "PATCH", json: { status: "forfeited" } });
      await draw();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        void draw();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draw]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen();
  };

  const showSlots = phase === "dept" || phase === "deptLocked" || phase === "name" || phase === "nameLocked";

  return (
    <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-6 lg:flex-row">
      <section className="flex flex-1 flex-col gap-4">
        {/* แถบตั้งค่า */}
        <div className="glass flex flex-wrap items-center gap-3 rounded-2xl p-3">
          <label className="flex min-w-[240px] flex-1 items-center gap-2">
            <span className="whitespace-nowrap text-white/70">🎁 ของรางวัล</span>
            <input
              className="input"
              placeholder="เช่น ทองคำ 1 สลึง, iPhone"
              value={prize}
              onChange={(e) => setPrize(e.target.value)}
              list="prize-options"
              disabled={busy}
            />
            <datalist id="prize-options">
              {prizeOptions.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-amber-400"
              checked={excludeWinners}
              onChange={(e) => setExcludeWinners(e.target.checked)}
              disabled={busy}
            />
            ไม่สุ่มคนที่ได้รางวัลแล้ว
          </label>
          <button className="btn-ghost text-sm" onClick={() => setSound(!sound)}>
            {sound ? "🔊 เสียงเปิด" : "🔇 เสียงปิด"}
          </button>
          <button className="btn-ghost text-sm" onClick={toggleFullscreen}>
            ⛶ เต็มจอ
          </button>
        </div>

        {/* เวที */}
        <div
          ref={stageRef}
          className="glass relative flex min-h-[520px] flex-1 flex-col items-center justify-center overflow-hidden rounded-3xl p-6 text-center [&:fullscreen]:rounded-none [&:fullscreen]:bg-[#12082b]"
        >
          <AnimatePresence mode="wait">
            {(phase === "idle" || phase === "loading") && (
              <motion.div
                key="idle"
                className="flex flex-col items-center gap-6"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.2 }}
              >
                <motion.div
                  className="text-[120px] leading-none drop-shadow-[0_0_40px_rgba(252,217,106,0.5)]"
                  animate={phase === "loading" ? { rotate: [0, -15, 15, -15, 15, 0] } : { y: [0, -14, 0] }}
                  transition={{ duration: phase === "loading" ? 0.6 : 2.4, repeat: Infinity }}
                >
                  🎁
                </motion.div>
                <h1 className="text-4xl font-bold text-gold md:text-6xl">{prize || "Lucky Draw"}</h1>
                <p className="text-white/70">
                  {!loaded
                    ? "กำลังโหลดรายชื่อ..."
                    : `ผู้มีสิทธิ์ลุ้นรางวัล ${remaining.toLocaleString()} คน จากทั้งหมด ${employees.length.toLocaleString()} คน`}
                </p>
                <button
                  className="btn-gold shine px-12 py-4 text-2xl"
                  onClick={() => void draw()}
                  disabled={!loaded || phase === "loading" || remaining === 0}
                >
                  {phase === "loading" ? "กำลังสุ่ม..." : "🎲 เริ่มสุ่ม"}
                </button>
                <p className="text-xs text-white/40">กด Spacebar เพื่อเริ่มสุ่มได้</p>
              </motion.div>
            )}

            {showSlots && (
              <motion.div
                key="slots"
                className="flex w-full max-w-4xl flex-col items-center gap-8"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.8 }}
              >
                {prize && <div className="text-xl text-white/60">ลุ้นรางวัล: {prize}</div>}
                <div className="w-full">
                  <div className="mb-1 text-lg text-white/50">แผนก</div>
                  <SlotText
                    value={deptText}
                    spinKey={phase === "dept" ? spinKey : -1}
                    locked={phase !== "dept"}
                    className="text-5xl font-bold md:text-7xl"
                  />
                </div>
                <AnimatePresence>
                  {(phase === "name" || phase === "nameLocked") && (
                    <motion.div
                      className="w-full"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                    >
                      <div className="mb-1 text-lg text-white/50">ผู้โชคดีคือ...</div>
                      <SlotText
                        value={nameText}
                        spinKey={phase === "name" ? spinKey : -2}
                        locked={phase === "nameLocked"}
                        className="text-5xl font-bold md:text-7xl"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
                {phase === "deptLocked" && (
                  <motion.div
                    className="text-2xl text-white/70"
                    animate={{ opacity: [0.3, 1, 0.3] }}
                    transition={{ duration: 1, repeat: Infinity }}
                  >
                    ใครกันนะ...
                  </motion.div>
                )}
              </motion.div>
            )}

            {phase === "full" && result && (
              <motion.div
                key="full"
                className="relative flex w-full max-w-4xl flex-col items-center gap-5"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 160, damping: 14 }}
              >
                <div className="rays pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[140vmin] -translate-x-1/2 -translate-y-1/2" />
                <motion.div
                  className="text-2xl text-white/80 md:text-3xl"
                  initial={{ y: -20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.2 }}
                >
                  🎉 ขอแสดงความยินดี 🎉
                </motion.div>
                {result.prize && (
                  <div className="shine rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-600 px-8 py-2 text-xl font-semibold shadow-lg md:text-2xl">
                    🏆 {result.prize}
                  </div>
                )}
                <div className="glass w-full rounded-3xl border-gold-400/40 px-6 py-8 shadow-[0_0_80px_rgba(246,195,59,0.25)]">
                  <div className="flex flex-wrap items-center justify-center gap-3 text-xl md:text-2xl">
                    <span className="rounded-full bg-white/10 px-4 py-1">แผนก {result.employee.dept || "-"}</span>
                    <span className="rounded-full bg-white/10 px-4 py-1 font-mono tracking-wider">
                      {result.employee.code || "-"}
                    </span>
                  </div>
                  <motion.div
                    className="mt-5 text-[clamp(2.5rem,6.5vw,6rem)] font-extrabold leading-tight text-gold drop-shadow-[0_0_30px_rgba(252,217,106,0.5)]"
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.35, type: "spring", stiffness: 200, damping: 12 }}
                  >
                    {result.employee.name.split(" ").map((part, i) => (
                      <span key={i} className="inline-block whitespace-nowrap px-[0.15em]">
                        {part}
                      </span>
                    ))}
                  </motion.div>
                  {result.employee.name_en && (
                    <div className="mt-3 text-xl text-white/60 md:text-2xl">{result.employee.name_en}</div>
                  )}
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <button className="btn-gold px-8 py-3 text-lg" onClick={() => void draw()} disabled={remaining === 0}>
                    🎲 สุ่มต่อ
                  </button>
                  <button className="btn-ghost px-6 py-3" onClick={() => void forfeitAndRedraw()}>
                    ไม่อยู่/สละสิทธิ์ → สุ่มใหม่
                  </button>
                  <button className="btn-ghost px-6 py-3" onClick={() => setPhase("idle")}>
                    กลับหน้าแรก
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl bg-rose-600/90 px-4 py-2 text-sm">
              {error}
            </div>
          )}
        </div>
      </section>

      {/* ผู้โชคดีล่าสุด */}
      <aside className="glass flex w-full flex-col rounded-2xl p-4 lg:w-80">
        <h2 className="mb-3 font-semibold text-gold-200">🏆 ผู้โชคดีล่าสุด</h2>
        {winners.length === 0 && <p className="text-sm text-white/50">ยังไม่มีผู้โชคดี</p>}
        <ol className="flex flex-col gap-2 overflow-auto lg:max-h-[70vh]">
          <AnimatePresence initial={false}>
            {winners.slice(0, 20).map((w) => (
              <motion.li
                key={w.id}
                layout
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                className={`rounded-xl bg-white/5 px-3 py-2 text-sm ${w.status === "forfeited" ? "opacity-40 line-through" : ""}`}
              >
                <div className="font-medium">{w.employee?.name}</div>
                <div className="text-xs text-white/50">
                  {w.employee?.dept} · {w.employee?.code}
                  {w.prize ? ` · ${w.prize}` : ""}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      </aside>
    </div>
  );
}
