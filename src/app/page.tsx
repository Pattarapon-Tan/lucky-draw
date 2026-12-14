"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SlotText from "@/components/SlotText";
import { api } from "@/lib/api";
import { burst, celebrate } from "@/lib/confetti";
import { eventLabel } from "@/lib/date";
import Modal from "@/components/Modal";
import { DEFAULT_SETTINGS, useDrawSettings, type DrawSettings } from "@/lib/settings";
import { fanfare, lock, preview, setSoundEnabled, setVolume, spinStart, startLoop, stopLoop, tick } from "@/lib/sound";
import { useSoundLibrary } from "@/lib/useSoundLibrary";
import type { DrawEvent, Employee, Prize, Winner } from "@/lib/types";
import { useStoredBool, useStoredString } from "@/lib/useStored";

type Phase = "idle" | "spin" | "nameLocked" | "full";
type DrawResult = Omit<Winner, "employee" | "event"> & { employee: Employee; remaining: number };
type DrawResponse = DrawResult & { winners?: DrawResult[] };
type MultiSlot = { text: string; key: number; locked: boolean; winner: DrawResult | null };
const MAX_MULTI = 10;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CUSTOM = "__custom__";

/** สลับลำดับแบบสุ่ม (Fisher-Yates) */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** วนรายการตามลำดับไปเรื่อย ๆ โดยข้ามค่าที่ skip(v) เป็นจริง (ค่าจริงที่กำลังจะออก) */
type Next = (skip?: (v: string) => boolean) => string;
function cycler(list: string[]): Next {
  let i = 0;
  return (skip) => {
    for (let n = 0; n < list.length; n++) {
      const v = list[i++ % list.length];
      if (!skip?.(v)) return v;
    }
    return "…"; // ทุกรายการตรงกับค่าจริง (เช่น มีแผนกเดียว)
  };
}

/** เวลาของช่วงชะลอ: รายการที่ k จาก n ค้างไว้นานขึ้นเรื่อย ๆ จาก fastMs ไปถึง slowMs */
const slowDelay = (k: number, n: number, fastMs: number, slowMs: number) => fastMs + (slowMs - fastMs) * (k / n) ** 2;
const slowDuration = (n: number, fastMs: number, slowMs: number) => {
  let t = 0;
  for (let k = 1; k <= n; k++) t += slowDelay(k, n, fastMs, slowMs);
  return t;
};

/**
 * วงล้อ: หมุนเร็วจนกว่า ready() จะเป็นจริง แล้วค่อย ๆ ช้าลงอีก slowItems รายการ
 * และหยุดที่ค่าจริง (final) โดยรายการก่อนหน้าจะไม่ซ้ำกับค่าจริง
 */
async function reel(opts: {
  show: (v: string) => void;
  next: () => string;
  final: () => string;
  ready: () => boolean;
  stop: () => boolean;
  fastMs: number;
  slowMs: number;
  slowItems: number;
  onStep?: () => void;
}) {
  const step = (v: string) => {
    opts.show(v);
    opts.onStep?.();
  };
  while (!opts.stop() && !opts.ready()) {
    step(opts.next());
    await sleep(opts.fastMs);
  }
  for (let k = 1; k <= opts.slowItems; k++) {
    if (opts.stop()) return;
    step(opts.next());
    await sleep(slowDelay(k, opts.slowItems, opts.fastMs, opts.slowMs));
  }
  if (!opts.stop()) step(opts.final());
}

export default function DrawPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [events, setEvents] = useState<DrawEvent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  const [eventId, setEventId] = useStoredString("ld_event", "");
  const [prizeSel, setPrizeSel] = useState(""); // prize id หรือ CUSTOM
  const [customPrize, setCustomPrize] = useState("");
  const [excludeWinners, setExcludeWinners] = useStoredBool("ld_exclude", true);
  const [sound, setSound] = useStoredBool("ld_sound", true);
  const { settings, update: updateSettings, reset: resetSettings } = useDrawSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  useSoundLibrary(settings.sounds);

  const [phase, setPhase] = useState<Phase>("idle");
  const [deptText, setDeptText] = useState("");
  const [nameText, setNameText] = useState("");
  const [deptKey, setDeptKey] = useState(0);
  const [nameKey, setNameKey] = useState(0);
  const [deptLocked, setDeptLocked] = useState(false);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [note, setNote] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);

  const alive = useRef(true);
  // ลำดับรายชื่อที่สลับแบบสุ่มครั้งแรกที่กดสุ่ม ใช้ต่อไปจนกว่าจะออกจากหน้านี้
  const order = useRef<{ list: Employee[]; names: Next; depts: Next } | null>(null);
  const getOrder = useCallback(() => {
    if (!order.current) {
      const list = shuffle(employees);
      order.current = {
        list,
        names: cycler(list.map((e) => e.name)),
        depts: cycler([...new Set(list.map((e) => e.dept).filter(Boolean))]),
      };
    }
    return order.current;
  }, [employees]);

  // สุ่มหลายคน
  const [count, setCount] = useState(1);
  const [multi, setMulti] = useState<MultiSlot[]>([]);
  const [results, setResults] = useState<DrawResult[]>([]);
  const [notes, setNotes] = useState<Record<string, { text: string; saved: boolean }>>({});
  const [respin, setRespin] = useState<{ index: number; text: string; key: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSoundEnabled(sound), [sound]);
  useEffect(() => setVolume(settings.volume), [settings.volume]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    () =>
      Promise.all([api<Employee[]>("/api/employees"), api<Winner[]>("/api/winners"), api<DrawEvent[]>("/api/events")])
        .then(([e, w, ev]) => {
          setEmployees(e);
          setWinners(w);
          setEvents(ev);
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoaded(true)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const event = events.find((e) => e.id === eventId) ?? null;
  const prizes = useMemo(() => event?.prizes ?? [], [event]);
  const wonCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of winners) if (w.prize_id && w.status === "won") m.set(w.prize_id, (m.get(w.prize_id) ?? 0) + 1);
    return m;
  }, [winners]);
  const left = useCallback((p: Prize) => p.quantity - (wonCount.get(p.id) ?? 0), [wonCount]);

  // ของรางวัลที่จะสุ่มรอบถัดไป: ที่เลือกไว้ (ถ้ายังเหลือ) ไม่งั้นชิ้นถัดไปที่ยังเหลือตามลำดับ
  const activePrize: Prize | null = useMemo(() => {
    if (prizeSel === CUSTOM) return null;
    const chosen = prizes.find((p) => p.id === prizeSel);
    if (chosen && left(chosen) > 0) return chosen;
    const start = chosen ? prizes.indexOf(chosen) : 0;
    return [...prizes.slice(start), ...prizes.slice(0, start)].find((p) => left(p) > 0) ?? null;
  }, [prizes, prizeSel, left]);
  const allPrizesDone = prizeSel !== CUSTOM && prizes.length > 0 && !activePrize;
  const prizeName = activePrize?.name ?? (prizeSel === CUSTOM || prizes.length === 0 ? customPrize.trim() : "");

  const eventWinners = useMemo(
    () => (eventId ? winners.filter((w) => w.event_id === eventId) : winners),
    [winners, eventId],
  );
  const remaining = useMemo(() => {
    if (!excludeWinners) return employees.length;
    const won = new Set(eventWinners.map((w) => w.employee?.id));
    return employees.filter((e) => !won.has(e.id)).length;
  }, [employees, eventWinners, excludeWinners]);

  const busy = phase === "spin" || phase === "nameLocked";

  // กันกดซ้ำ (ดับเบิลคลิก / กดปุ่มอื่นระหว่างรอ API): ทำได้ทีละคำสั่งเท่านั้น
  const actionLock = useRef(false);
  const [pending, setPending] = useState(false);
  const runOnce = useCallback(async (fn: () => Promise<unknown>) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setPending(true);
    try {
      await fn();
    } finally {
      actionLock.current = false;
      setPending(false);
    }
  }, []);

  const drawOne = useCallback(async () => {
    if (activePrize) setPrizeSel(activePrize.id);
    setError("");
    setResult(null);
    setMulti([]);
    setResults([]);
    setNote("");
    setNoteSaved(false);
    setDeptLocked(false);
    setPhase("spin");
    spinStart();
    startLoop();

    // ยิง API ไปพร้อมกับเริ่มหมุนทันที
    const st: { res?: DrawResult; failed?: Error; deptDoneAt: number } = { deptDoneAt: 0 };
    void api<DrawResult>("/api/draw", {
      method: "POST",
      json: { eventId: eventId || null, prizeId: activePrize?.id ?? null, prize: prizeName, excludeWinners },
    })
      .then((r) => (st.res = r))
      .catch((e: Error) => (st.failed = e));

    const ord = getOrder();
    const finalDept = () => (st.res ? st.res.employee.dept || "-" : undefined);
    const finalName = () => st.res?.employee.name;
    let sameDept: Next | null = null;

    const stop = () => !alive.current || !!st.failed;
    const { deptSeconds, nameSeconds, slowItems, fastMs, slowMs } = settings;
    const t0 = performance.now();
    const slowMsTotal = slowDuration(slowItems, fastMs, slowMs);
    await Promise.all([
      reel({
        show: (v) => {
          setDeptText(v);
          setDeptKey((k) => k + 1);
        },
        next: () => ord.depts((v) => v === finalDept()),
        final: () => finalDept()!,
        ready: () => !!st.res && performance.now() - t0 >= deptSeconds * 1000 - slowMsTotal,
        stop,
        fastMs,
        slowMs,
        slowItems,
        onStep: () => tick("dept"),
      }).then(() => {
        if (stop() || !st.res) return;
        lock();
        burst();
        setDeptLocked(true);
        const dept = st.res.employee.dept;
        const same = ord.list.filter((e) => e.dept === dept && e.name !== st.res!.employee.name).map((e) => e.name);
        sameDept = same.length >= 2 ? cycler(same) : null; // คนในแผนกน้อยเกินไป ใช้รายชื่อทั้งหมด
        st.deptDoneAt = performance.now();
      }),
      reel({
        show: (v) => {
          setNameText(v);
          setNameKey((k) => k + 1);
        },
        next: () => (sameDept ?? ord.names)((v) => v === finalName()),
        final: () => finalName()!,
        ready: () => !!st.res && !!st.deptDoneAt && performance.now() - st.deptDoneAt >= nameSeconds * 1000 - slowMsTotal,
        stop,
        fastMs,
        slowMs,
        slowItems,
        onStep: () => st.deptDoneAt && tick("name"),
      }),
    ]);
    stopLoop();
    if (!alive.current) return;
    if (st.failed || !st.res) {
      setError(st.failed?.message ?? "สุ่มไม่สำเร็จ");
      setPhase("idle");
      return;
    }
    lock();
    setPhase("nameLocked");
    await sleep(1200);
    setResult(st.res);
    setPhase("full");
    fanfare();
    celebrate();
    void load();
  }, [activePrize, eventId, prizeName, excludeWinners, load, settings, getOrder]);

  /** สุ่มหลายคน: หมุนชื่อทุกช่องพร้อมกัน แล้วหยุดทีละช่อง */
  const drawMany = useCallback(
    async (n: number) => {
      if (activePrize) setPrizeSel(activePrize.id);
      setError("");
      setResult(null);
      setResults([]);
      setNotes({});
      setRespin(null);
      setMulti(Array.from({ length: n }, () => ({ text: "", key: 0, locked: false, winner: null })));
      setPhase("spin");
      spinStart();
      startLoop();

      const st: { res?: DrawResult[]; failed?: Error } = {};
      void api<DrawResponse>("/api/draw", {
        method: "POST",
        json: { eventId: eventId || null, prizeId: activePrize?.id ?? null, prize: prizeName, excludeWinners, count: n },
      })
        .then((r) => (st.res = r.winners ?? [r]))
        .catch((e: Error) => (st.failed = e));

      const ord = getOrder();
      const isWinner = (v: string) => !!st.res?.some((w) => w.employee.name === v);
      const stop = () => !alive.current || !!st.failed;
      const { nameSeconds, slowItems, fastMs, slowMs, revealGapMs } = settings;
      const slowMsTotal = slowDuration(slowItems, fastMs, slowMs);
      const t0 = performance.now();
      const locked: boolean[] = Array(n).fill(false);
      const patch = (i: number, p: Partial<MultiSlot>) =>
        setMulti((m) => m.map((x, j) => (j === i ? { ...x, ...p, key: p.text !== undefined ? x.key + 1 : x.key } : x)));

      await Promise.all(
        Array.from({ length: n }, (_, i) =>
          reel({
            show: (v) => patch(i, { text: v }),
            next: () => ord.names(isWinner),
            final: () => st.res![i].employee.name,
            // หมุนและชะลอพร้อมกัน แล้วหยุดเรียงตามลำดับ ห่างกันช่องละ revealGapMs
            ready: () => !!st.res && performance.now() - t0 >= nameSeconds * 1000 - slowMsTotal + i * revealGapMs,
            stop,
            fastMs,
            slowMs,
            slowItems,
            onStep: () => locked.indexOf(false) === i && tick("name"), // ติ๊กเฉพาะช่องที่กำลังจะหยุดถัดไป
          }).then(() => {
            if (stop() || !st.res) return;
            locked[i] = true;
            lock();
            patch(i, { locked: true, winner: st.res[i] });
          }),
        ),
      );
      stopLoop();
      if (!alive.current) return;
      if (st.failed || !st.res) {
        setError(st.failed?.message ?? "สุ่มไม่สำเร็จ");
        setMulti([]);
        setPhase("idle");
        return;
      }
      setPhase("nameLocked");
      await sleep(1200);
      setResults(st.res);
      setPhase("full");
      fanfare();
      celebrate();
      void load();
    },
    [activePrize, eventId, prizeName, excludeWinners, load, settings, getOrder],
  );

  const maxCount = Math.max(1, Math.min(MAX_MULTI, remaining, activePrize ? left(activePrize) : MAX_MULTI));
  const drawCount = Math.min(count, maxCount);

  const draw = useCallback(async () => {
    if (busy || !loaded || employees.length === 0 || allPrizesDone) return;
    await (drawCount > 1 ? drawMany(drawCount) : drawOne());
  }, [busy, loaded, employees.length, allPrizesDone, drawCount, drawMany, drawOne]);

  const startDraw = useCallback(() => runOnce(draw), [runOnce, draw]);

  const saveNoteOf = async (w: DrawResult) => {
    try {
      await api(`/api/winners/${w.id}`, { method: "PATCH", json: { note: notes[w.id]?.text ?? "" } });
      setNotes((n) => ({ ...n, [w.id]: { text: n[w.id]?.text ?? "", saved: true } }));
      void load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  /** สละสิทธิ์ 1 คนในการสุ่มหลายคน แล้วสุ่มแทนเฉพาะช่องนั้น */
  const redrawOne = useCallback(async (i: number) => {
    const w = results[i];
    if (!w || respin) return;
    setError("");
    try {
      await api(`/api/winners/${w.id}`, { method: "PATCH", json: { status: "forfeited", note: notes[w.id]?.text || undefined } });
    } catch (err) {
      return setError((err as Error).message);
    }
    setRespin({ index: i, text: "", key: 0 });
    spinStart();
    const st: { res?: DrawResult; failed?: Error } = {};
    void api<DrawResult>("/api/draw", {
      method: "POST",
      json: { eventId: w.event_id, prizeId: w.prize_id, prize: w.prize, excludeWinners, count: 1 },
    })
      .then((r) => (st.res = r))
      .catch((e: Error) => (st.failed = e));
    const ord = getOrder();
    const stop = () => !alive.current || !!st.failed;
    const { nameSeconds, slowItems, fastMs, slowMs } = settings;
    const t0 = performance.now();
    await reel({
      show: (v) => setRespin((r) => r && { ...r, text: v, key: r.key + 1 }),
      next: () => ord.names((v) => v === st.res?.employee.name),
      final: () => st.res!.employee.name,
      ready: () => !!st.res && performance.now() - t0 >= nameSeconds * 1000 - slowDuration(slowItems, fastMs, slowMs),
      stop,
      fastMs,
      slowMs,
      slowItems,
      onStep: () => tick("name"),
    });
    if (!alive.current) return;
    setRespin(null);
    if (st.failed || !st.res) {
      setError(st.failed?.message ?? "สุ่มไม่สำเร็จ");
      void load();
      return;
    }
    const res = st.res;
    lock();
    burst();
    setResults((rs) => rs.map((x, j) => (j === i ? res : x)));
    void load();
  }, [results, respin, notes, excludeWinners, getOrder, settings, load]);

  const saveNote = async () => {
    if (!result) return;
    try {
      await api(`/api/winners/${result.id}`, { method: "PATCH", json: { note } });
      setNoteSaved(true);
      void load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const forfeitAndRedraw = () =>
    runOnce(async () => {
      if (!result) return;
      try {
        await api(`/api/winners/${result.id}`, { method: "PATCH", json: { status: "forfeited", note: note || undefined } });
        await load();
        setPhase("idle");
      } catch (err) {
        return setError((err as Error).message);
      }
      // รอให้หน้าอัปเดตสถานะก่อน แล้วสุ่มใหม่ (ยังถือล็อกไว้ จึงกดซ้ำไม่ได้)
      await new Promise((r) => setTimeout(r, 50));
      await drawRef.current();
    });
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        if (!e.repeat) void startDraw();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startDraw]);

  const [isFull, setIsFull] = useState(false);
  useEffect(() => {
    const on = () => setIsFull(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen();
  };

  const canDraw = loaded && employees.length > 0 && remaining > 0 && !allPrizesDone;

  // เลือกของรางวัล + จำนวนคน (ใช้ทั้งแถบด้านบนและตอนเต็มจอ)
  // withSelect: แสดง dropdown ของรางวัล (ตอนเต็มจอ) · ปกติเลือกจากรายการด้านซ้าย
  const prizeControls = (withSelect: boolean) => (
    <>
      {withSelect && prizes.length > 0 && (
        <select
          className="input w-auto max-w-sm [&>option]:bg-panel"
          value={prizeSel === CUSTOM ? CUSTOM : (activePrize?.id ?? "")}
          onChange={(e) => setPrizeSel(e.target.value)}
          disabled={busy}
          aria-label="ของรางวัล"
        >
          {allPrizesDone && <option value="">🎉 แจกครบทุกรางวัลแล้ว</option>}
          {prizes.map((p) => (
            <option key={p.id} value={p.id} disabled={left(p) <= 0}>
              🎁 {p.name} (เหลือ {Math.max(0, left(p))}/{p.quantity})
            </option>
          ))}
          <option value={CUSTOM}>✏️ พิมพ์ชื่อของรางวัลเอง</option>
        </select>
      )}
      {(prizes.length === 0 || prizeSel === CUSTOM) && (
        <input
          className="input max-w-xs"
          placeholder="🎁 ของรางวัล (ไม่บังคับ)"
          value={customPrize}
          onChange={(e) => setCustomPrize(e.target.value)}
          disabled={busy}
        />
      )}
      <label className="flex items-center gap-2 text-sm">
        จำนวน
        <select
          className="input w-auto [&>option]:bg-panel"
          value={drawCount}
          onChange={(e) => setCount(Number(e.target.value))}
          disabled={busy || !!respin}
          aria-label="จำนวนคนที่สุ่มต่อครั้ง"
        >
          {Array.from({ length: maxCount }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1} คน
            </option>
          ))}
        </select>
      </label>
    </>
  );
  const shownPrize = phase === "full" ? result?.prize : prizeName;

  return (
    <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-6 lg:flex-row">
      {prizes.length > 0 && (
        <aside className="glass flex w-full flex-col rounded-2xl p-3 lg:w-72 lg:shrink-0">
          <h2 className="mb-2 flex items-baseline justify-between px-1 font-semibold text-gold-200">
            🎁 ของรางวัล
            <span className="text-xs font-normal text-white/50">
              เหลือ {prizes.reduce((n, p) => n + Math.max(0, left(p)), 0)}/{prizes.reduce((n, p) => n + p.quantity, 0)} ชิ้น
            </span>
          </h2>
          <ul className="flex flex-col gap-1.5 overflow-auto lg:max-h-[78vh]">
            {prizes.map((p) => {
              const l = Math.max(0, left(p));
              const done = l <= 0;
              const active = prizeSel !== CUSTOM && activePrize?.id === p.id;
              return (
                <li key={p.id}>
                  <button
                    className={`w-full rounded-xl px-3 py-2 text-left transition ${
                      active
                        ? "bg-gold-400/20 ring-1 ring-gold-300"
                        : done
                          ? "cursor-not-allowed opacity-40"
                          : "bg-white/5 hover:bg-white/10"
                    }`}
                    onClick={() => setPrizeSel(p.id)}
                    disabled={done || busy || !!respin || pending}
                    aria-pressed={active}
                    title={p.name}
                  >
                    <div className={`line-clamp-2 text-sm font-medium ${active ? "text-gold-200" : ""} ${done ? "line-through" : ""}`}>{p.name}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div className={`h-full rounded-full ${done ? "bg-white/30" : "bg-gold-400"}`} style={{ width: `${(l / p.quantity) * 100}%` }} />
                      </div>
                      <span className={`shrink-0 text-xs tabular-nums ${done ? "text-emerald-300" : "text-white/70"}`}>
                        {done ? "✓ หมดแล้ว" : `เหลือ ${l}/${p.quantity}`}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
            <li>
              <button
                className={`w-full rounded-xl px-3 py-2 text-left text-sm transition ${prizeSel === CUSTOM ? "bg-gold-400/20 ring-1 ring-gold-300" : "bg-white/5 text-white/60 hover:bg-white/10"}`}
                onClick={() => setPrizeSel(CUSTOM)}
                disabled={busy || !!respin}
              >
                ✏️ พิมพ์ชื่อของรางวัลเอง
              </button>
            </li>
          </ul>
        </aside>
      )}
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        {/* แถบตั้งค่า */}
        <div className="glass flex flex-wrap items-center gap-3 rounded-2xl p-3">
          <select
            className="input w-auto max-w-xs [&>option]:bg-panel"
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              setPrizeSel("");
            }}
            disabled={busy}
            aria-label="งาน"
          >
            <option value="">📅 ไม่ระบุงาน</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                📅 {eventLabel(e)}
              </option>
            ))}
          </select>
          {prizeControls(false)}
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-amber-400"
              checked={excludeWinners}
              onChange={(e) => setExcludeWinners(e.target.checked)}
              disabled={busy}
            />
            ไม่สุ่มคนที่ได้รางวัลแล้ว{eventId ? "ในงานนี้" : ""}
          </label>
          <div className="ml-auto flex gap-2">
            <button className="btn-ghost text-sm" onClick={() => setSound(!sound)} title="เปิด/ปิดเสียง">
              {sound ? "🔊" : "🔇"}
            </button>
            <button className="btn-ghost text-sm" onClick={() => setSettingsOpen(true)} disabled={busy}>
              ⚙️ ตั้งค่า
            </button>
            <button className="btn-ghost text-sm" onClick={toggleFullscreen}>
              ⛶ เต็มจอ
            </button>
          </div>
        </div>

        {/* เวที */}
        <div
          ref={stageRef}
          data-fit-box
          className="relative flex min-h-[560px] min-w-0 flex-1 flex-col items-center justify-center overflow-hidden p-6 text-center [&:fullscreen]:bg-page"
        >
          {isFull && (phase === "idle" || phase === "full") && !respin && (
            <div className="absolute left-4 top-4 z-20 flex flex-wrap items-center gap-2 text-left opacity-40 transition hover:opacity-100 focus-within:opacity-100">
              {prizeControls(true)}
              <button className="btn-ghost text-sm" onClick={toggleFullscreen} title="ออกจากเต็มจอ">
                ✕
              </button>
            </div>
          )}
          {event && phase !== "full" && (
            <div className="absolute left-0 right-0 top-4 text-lg text-white/50 md:text-xl">{eventLabel(event)}</div>
          )}
          <AnimatePresence mode="wait">
            {phase === "idle" && (
              <motion.div
                key="idle"
                className="flex flex-col items-center gap-6"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.2 }}
              >
                <motion.div
                  className="text-[120px] leading-none drop-shadow-[0_0_40px_rgba(252,217,106,0.5)]"
                  animate={{ y: [0, -14, 0] }}
                  transition={{ duration: 2.4, repeat: Infinity }}
                >
                  🎁
                </motion.div>
                <h1 className="max-w-full break-words px-4 py-[0.15em] text-5xl font-bold leading-[1.4] text-gold md:text-7xl">{prizeName || "Lucky Draw"}</h1>
                {activePrize && (
                  <p className="text-xl text-white/70">
                    รางวัลนี้เหลือ {left(activePrize)} จาก {activePrize.quantity} รางวัล
                  </p>
                )}
                <p className="text-white/60">
                  {!loaded
                    ? "กำลังโหลดรายชื่อ..."
                    : allPrizesDone
                      ? "🎉 แจกของรางวัลในงานนี้ครบแล้ว"
                      : `ผู้มีสิทธิ์ลุ้นรางวัล ${remaining.toLocaleString()} คน จากทั้งหมด ${employees.length.toLocaleString()} คน`}
                </p>
                <button className="btn-gold shine px-14 py-5 text-3xl" onClick={() => void startDraw()} disabled={!canDraw || pending}>
                  🎲 {drawCount > 1 ? `สุ่ม ${drawCount} คน` : "เริ่มสุ่ม"}
                </button>
                <p className="text-xs text-white/40">กด Spacebar เพื่อเริ่มสุ่มได้</p>
              </motion.div>
            )}

            {(phase === "spin" || phase === "nameLocked") && multi.length > 0 && (
              <motion.div
                key="multi"
                className="flex w-full flex-col items-center gap-4"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
              >
                <Fit className="flex w-full flex-col items-center gap-4">
                {shownPrize && <PrizeBanner label="🎁 ลุ้นรางวัล" name={shownPrize} count={multi.length} small />}
                <div className={`grid w-full gap-x-12 gap-y-2 ${multi.length > 3 ? "md:grid-cols-2" : "max-w-6xl"}`}>
                  {multi.map((m, i) => (
                    <div key={i} className="flex min-w-0 items-center gap-4 text-left">
                      <span className={`w-12 shrink-0 text-right text-3xl font-bold ${m.locked ? "text-gold-300" : "text-white/30"}`}>{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <SlotText
                          value={m.text}
                          spinKey={m.locked ? -1 : m.key}
                          locked={m.locked}
                          className={`${multiSize(multi.length)} font-extrabold leading-[1.3]`}
                        />
                        <div className={`${metaSize(multi.length)} min-w-0`}>{m.winner && <WinnerMeta w={m.winner} n={multi.length} />}</div>
                      </div>
                    </div>
                  ))}
                </div>
                </Fit>
              </motion.div>
            )}

            {phase === "full" && results.length > 0 && (
              <motion.div
                key="multi-full"
                className="relative flex w-full flex-col items-center gap-3"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 160, damping: 16 }}
              >
                <div className="rays pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[140vmin] -translate-x-1/2 -translate-y-1/2" />
                <Fit className="flex w-full flex-col items-center gap-2">
                  <div className={`text-white/80 ${results.length > 6 ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl"}`}>🎉 ขอแสดงความยินดี 🎉</div>
                  {results[0].prize && <PrizeBanner label="🏆 ได้รับรางวัล" name={results[0].prize} count={results.length} small />}
                <div className={`grid w-full gap-x-12 py-1 ${results.length > 6 ? "gap-y-1.5" : "gap-y-3"} ${results.length > 3 ? "md:grid-cols-2" : "max-w-6xl"}`}>
                  {results.map((w, i) => {
                    const n = notes[w.id];
                    return (
                      <motion.div
                        key={w.id}
                        className="flex min-w-0 items-start gap-4 text-left"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.15 + i * 0.08 }}
                      >
                        <span className="w-12 shrink-0 text-right text-3xl font-bold leading-[1.3] text-gold-300">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          {respin?.index === i ? (
                            <SlotText value={respin.text} spinKey={respin.key} locked={false} className={`${multiSize(results.length)} font-extrabold leading-[1.3]`} />
                          ) : (
                            <div
                              title={w.employee.name}
                              className={`${multiSize(results.length)} truncate px-[0.1em] font-extrabold leading-[1.3] text-gold drop-shadow-[0_0_20px_rgba(252,217,106,0.45)]`}
                            >
                              {w.employee.name}
                            </div>
                          )}
                          <div className={`min-w-0 ${metaSize(results.length)}`}>
                            {respin?.index === i ? (
                              <span className="text-[0.75em] text-white/45">กำลังสุ่มแทน...</span>
                            ) : (
                              <WinnerMeta w={w} n={results.length} />
                            )}
                          </div>
                          <div className={`flex items-center gap-2 ${results.length > 6 ? "" : "mt-1"}`}>
                            <input
                              className="min-w-0 flex-1 border-b border-white/20 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-white/35 focus:border-gold-400"
                              placeholder="📝 หมายเหตุ"
                              value={n?.text ?? ""}
                              onChange={(e) => setNotes((x) => ({ ...x, [w.id]: { text: e.target.value, saved: false } }))}
                              onKeyDown={(e) => e.key === "Enter" && void saveNoteOf(w)}
                              disabled={respin?.index === i}
                            />
                            <button className="btn-ghost whitespace-nowrap px-3 py-1 text-xs" onClick={() => void saveNoteOf(w)} disabled={!n || (!n.text.trim() && !n.saved) || respin?.index === i}>
                              {n?.saved ? "✓ บันทึกแล้ว" : "บันทึก"}
                            </button>
                            <button className="btn-ghost whitespace-nowrap px-3 py-1 text-xs" onClick={() => void runOnce(() => redrawOne(i))} disabled={!!respin || pending}>
                              สละสิทธิ์ → สุ่มแทน
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <button className="btn-gold px-8 py-3 text-lg" onClick={() => void startDraw()} disabled={!canDraw || !!respin || pending}>
                    🎲 สุ่มต่อ{drawCount > 1 ? ` ${drawCount} คน` : ""}
                    {activePrize && activePrize.id !== results[0].prize_id ? `: ${activePrize.name}` : ""}
                  </button>
                  <button className="btn-ghost px-6 py-3" onClick={() => setPhase("idle")} disabled={!!respin || pending}>
                    กลับหน้าแรก
                  </button>
                </div>
                </Fit>
              </motion.div>
            )}

            {(phase === "spin" || phase === "nameLocked") && multi.length === 0 && (
              <motion.div
                key="reels"
                className="flex w-full flex-col items-center gap-6"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85 }}
              >
                {shownPrize && <PrizeBanner label="🎁 ลุ้นรางวัล" name={shownPrize} />}
                <div className="flex w-full flex-col gap-6">
                  <Reel label="แผนก" value={deptText} spinKey={deptLocked ? -1 : deptKey} locked={deptLocked} size="text-[clamp(4rem,min(9vw,13vh),13rem)]" />
                  <Reel
                    label="ชื่อพนักงาน"
                    value={nameText}
                    spinKey={phase === "nameLocked" ? -1 : nameKey}
                    locked={phase === "nameLocked"}
                    size="text-[clamp(3.5rem,min(8vw,13vh),12rem)]"
                  />
                </div>
              </motion.div>
            )}

            {phase === "full" && result && (
              <motion.div
                key="full"
                className="relative flex w-full flex-col items-center gap-3"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 160, damping: 14 }}
              >
                <div className="rays pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[140vmin] -translate-x-1/2 -translate-y-1/2" />
                <motion.div
                  className="text-3xl text-white/80 md:text-5xl"
                  initial={{ y: -20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.2 }}
                >
                  🎉 ขอแสดงความยินดี 🎉
                </motion.div>
                {result.prize && <PrizeBanner label="🏆 ได้รับรางวัล" name={result.prize} code={result.prize_code} />}
                {result.prize_sponsor && (
                  <div className="text-xl text-white/70 md:text-2xl">🤝 สนับสนุนโดย {result.prize_sponsor}</div>
                )}
                <div className="w-full px-2 py-4">
                  <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-3xl text-white/85 md:text-5xl">
                    <span>แผนก {result.employee.dept || "-"}</span>
                    <span className="text-white/30">|</span>
                    <span className="tracking-wider">{result.employee.code || "-"}</span>
                  </div>
                  <motion.div
                    title={result.employee.name}
                    className="mt-2 truncate px-[0.1em] text-[clamp(3.5rem,min(8vw,12vh),11rem)] font-extrabold leading-[1.25] text-gold drop-shadow-[0_0_30px_rgba(252,217,106,0.5)]"
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.35, type: "spring", stiffness: 200, damping: 12 }}
                  >
                    {result.employee.name}
                  </motion.div>
                  {result.employee.name_en && (
                    <div className="mt-3 text-xl text-white/60 md:text-2xl">{result.employee.name_en}</div>
                  )}
                  <div className="mx-auto mt-3 flex max-w-xl items-center gap-2">
                    <input
                      className="w-full border-b border-white/20 bg-transparent px-2 py-2 text-center text-lg outline-none placeholder:text-white/35 focus:border-gold-400"
                      placeholder="📝 หมายเหตุ (ถ้ามี) เช่น รับแทนโดย..."
                      value={note}
                      onChange={(e) => {
                        setNote(e.target.value);
                        setNoteSaved(false);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && void saveNote()}
                    />
                    <button className="btn-ghost whitespace-nowrap" onClick={() => void saveNote()} disabled={!note.trim() && !noteSaved}>
                      {noteSaved ? "✓ บันทึกแล้ว" : "บันทึก"}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <button className="btn-gold px-8 py-3 text-lg" onClick={() => void startDraw()} disabled={!canDraw || pending}>
                    🎲 สุ่มต่อ{activePrize && activePrize.id !== result.prize_id ? `: ${activePrize.name}` : ""}
                  </button>
                  <button className="btn-ghost px-6 py-3" onClick={() => void forfeitAndRedraw()} disabled={pending}>
                    ไม่อยู่/สละสิทธิ์ → สุ่มใหม่
                  </button>
                  <button className="btn-ghost px-6 py-3" onClick={() => setPhase("idle")} disabled={pending}>
                    กลับหน้าแรก
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl bg-rose-600/90 px-4 py-2 text-sm">{error}</div>
          )}
        </div>
      </section>

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="⚙️ ตั้งค่าการสุ่ม">
        <div className="flex flex-col gap-4">
          <Slider label="เวลาหมุนแผนก" unit="วินาที" min={2} max={15} step={0.5} k="deptSeconds" s={settings} set={updateSettings} />
          <Slider label="เวลาหมุนชื่อ (หลังแผนกหยุด)" unit="วินาที" min={2} max={20} step={0.5} k="nameSeconds" s={settings} set={updateSettings} />
          <Slider label="จำนวนรายการช่วงค่อย ๆ ช้าลงก่อนหยุด" unit="รายการ" min={1} max={30} step={1} k="slowItems" s={settings} set={updateSettings} />
          <Slider label="ความเร็วตอนหมุน (น้อย = เร็ว)" unit="ms/รอบ" min={30} max={200} step={10} k="fastMs" s={settings} set={updateSettings} />
          <Slider label="ความช้าก่อนหยุด (มาก = ช้า)" unit="ms/รอบ" min={200} max={1500} step={50} k="slowMs" s={settings} set={updateSettings} />
          <Slider label="สุ่มหลายคน: ระยะห่างการเฉลยแต่ละคน" unit="ms" min={0} max={2000} step={50} k="revealGapMs" s={settings} set={updateSettings} />
          <Slider label="ระดับเสียง" unit="%" min={0} max={1} step={0.05} k="volume" s={settings} set={updateSettings} pct />
          <p className="text-xs text-white/50">
            ค่าที่ปรับจะถูกจำไว้ในเบราว์เซอร์เครื่องนี้ (LocalStorage) · เปลี่ยนเสียงแต่ละจังหวะได้ที่เมนู{" "}
            <a href="/sounds" className="text-gold-300 underline">🔊 เสียง</a>
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn-ghost mr-auto" onClick={() => { setSound(true); preview(); }}>
              🔈 ทดลองเสียง
            </button>
            <button className="btn-ghost" onClick={resetSettings}>
              ค่าเริ่มต้น
            </button>
            <button className="btn-gold" onClick={() => setSettingsOpen(false)}>
              เสร็จสิ้น
            </button>
          </div>
        </div>
      </Modal>

      {/* ผู้โชคดีล่าสุด */}
      <aside className="glass flex w-full flex-col rounded-2xl p-4 lg:w-80">
        <h2 className="mb-3 font-semibold text-gold-200">🏆 ผู้โชคดีล่าสุด{event ? `: ${event.name}` : ""}</h2>
        {eventWinners.length === 0 && <p className="text-sm text-white/50">ยังไม่มีผู้โชคดี</p>}
        <ol className="flex flex-col gap-2 overflow-auto lg:max-h-[75vh]">
          <AnimatePresence initial={false}>
            {eventWinners.slice(0, 30).map((w) => (
              <motion.li
                key={w.id}
                layout
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                className={`rounded-xl bg-white/5 px-3 py-2 text-sm ${w.status === "forfeited" ? "opacity-40" : ""}`}
              >
                <div className={`font-medium ${w.status === "forfeited" ? "line-through" : ""}`}>{w.employee?.name}</div>
                <div className="text-xs text-white/50">
                  {w.employee?.dept} · {w.employee?.code}
                  {w.prize ? ` · ${w.prize}` : ""}
                  {w.prize_code ? ` (${w.prize_code})` : ""}
                </div>
                {w.note && <div className="mt-1 text-xs text-amber-200/80">📝 {w.note}</div>}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      </aside>
    </div>
  );
}

/** สุ่มหลายคน: แผนก (เด่น) + รหัสพนักงาน + รหัสรางวัล ใต้ชื่อ */
const rowsOf = (n: number) => (n > 3 ? Math.ceil(n / 2) : n); // เกิน 3 คนแบ่งเป็น 2 คอลัมน์
const metaSize = (n: number) =>
  rowsOf(n) <= 3 ? "min-h-[2.6rem] text-[clamp(1.4rem,min(2.6vw,4vh),2.4rem)]" : rowsOf(n) <= 4 ? "min-h-[2.2rem] text-[clamp(1.2rem,min(2.1vw,3.4vh),2rem)]" : "min-h-[1.9rem] text-[clamp(1rem,min(1.6vw,2.8vh),1.6rem)]";

/** ย่อเนื้อหาให้พอดีความสูงเวที (เช่น สุ่ม 10 คนบนจอเตี้ย) */
function Fit({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    const box = el?.closest<HTMLElement>("[data-fit-box]");
    if (!el || !box) return;
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(box);
      const avail = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      setScale(Math.min(1, avail / el.offsetHeight));
    });
    ro.observe(el);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={`transition-transform duration-300 ${className ?? ""}`} style={scale < 1 ? { transform: `scale(${scale})` } : undefined}>
      {children}
    </div>
  );
}

/** ชื่อของรางวัลตัวใหญ่ ชัด ๆ (ตอนหมุนและตอนประกาศ) */
function PrizeBanner({ label, name, count = 1, code, small }: { label: string; name: string; count?: number; code?: string | null; small?: boolean }) {
  return (
    <div className="flex max-w-full flex-col items-center">
      <span className="text-base tracking-wide text-white/60 md:text-xl">{label}</span>
      <div
        className={`max-w-full break-words px-[0.2em] text-center font-extrabold leading-[1.35] text-white [text-shadow:var(--prize-shadow)] ${
          small ? "text-[clamp(1.8rem,min(4vw,6vh),4.5rem)]" : "text-[clamp(2.5rem,min(5.5vw,9vh),6.5rem)]"
        }`}
      >
        {name}
        {count > 1 && <span className="text-pink-200"> × {count}</span>}
        {code && <span className="ml-[0.4em] rounded-xl bg-pink-400/25 px-[0.3em] align-middle text-[0.6em] text-pink-100">{code}</span>}
      </div>
    </div>
  );
}

function WinnerMeta({ w, n }: { w: DrawResult; n: number }) {
  return (
    <span className={`flex min-w-0 flex-col ${metaSize(n)}`}>
      <span className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 rounded-lg bg-sky-400/20 px-3 font-bold text-sky-100">{w.employee.dept || "-"}</span>
        {w.prize_code && <span className="shrink-0 rounded-md bg-pink-400/15 px-2 text-[0.75em] text-pink-200">🎁 {w.prize_code}</span>}
        <span className="truncate text-[0.75em] text-white/60">
          {w.employee.code || "-"}
          {w.employee.name_en && <span className="text-white/40"> · {w.employee.name_en}</span>}
        </span>
      </span>
      {w.prize_sponsor && (
        <span className="truncate text-[0.65em] text-emerald-200/90" title={`สนับสนุนโดย ${w.prize_sponsor}`}>
          🤝 สนับสนุนโดย {w.prize_sponsor}
        </span>
      )}
    </span>
  );
}

/** ขนาดตัวอักษรชื่อเมื่อสุ่มหลายคน */
const multiSize = (n: number) =>
  n <= 2
    ? "text-[clamp(2.5rem,min(5vw,9vh),6rem)]"
    : n <= 3
      ? "text-[clamp(2rem,min(4.5vw,7vh),4.5rem)]"
      : n <= 6
        ? "text-[clamp(1.8rem,min(2.9vw,7vh),3.8rem)]"
        : "text-[clamp(1.5rem,min(2.4vw,5vh),3rem)]";

function Reel({ label, value, spinKey, locked, size }: { label: string; value: string; spinKey: number; locked: boolean; size: string }) {
  return (
    <div className="relative">
      <div className="flex items-center justify-center gap-2 text-2xl text-white/60 md:text-3xl">
        {label}
        {locked && (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-emerald-300">
            ✓
          </motion.span>
        )}
      </div>
      <SlotText value={value} spinKey={spinKey} locked={locked} className={`${size} font-extrabold leading-[1.35]`} />
    </div>
  );
}

function Slider({
  label,
  unit,
  min,
  max,
  step,
  k,
  s,
  set,
  pct,
}: {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  k: Exclude<keyof DrawSettings, "sounds">;
  s: DrawSettings;
  set: (p: Partial<DrawSettings>) => void;
  pct?: boolean;
}) {
  const v = s[k];
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex justify-between text-white/70">
        {label}
        <b className="text-gold-200">
          {pct ? Math.round(v * 100) : v} {unit}
          {v === DEFAULT_SETTINGS[k] && <span className="ml-1 text-xs font-normal text-white/40">(ค่าเริ่มต้น)</span>}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => set({ [k]: Number(e.target.value) })}
        className="accent-amber-400"
      />
    </label>
  );
}
