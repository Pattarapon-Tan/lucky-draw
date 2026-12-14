"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { formatCodes, parseCodes } from "@/lib/prizeCodes";
import { api } from "@/lib/api";
import { thaiDate } from "@/lib/date";
import type { DrawEvent, Prize, Winner } from "@/lib/types";

export default function PrizesPage() {
  const [events, setEvents] = useState<DrawEvent[]>([]);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [eventForm, setEventForm] = useState<{ id?: string; name: string; event_date: string } | null>(null);
  const [prizeName, setPrizeName] = useState("");
  const [prizeQty, setPrizeQty] = useState(1);
  const [prizeCodes, setPrizeCodes] = useState("");
  const parsedCodes = useMemo(() => parseCodes(prizeCodes), [prizeCodes]);

  const load = useCallback(
    () =>
      Promise.all([api<DrawEvent[]>("/api/events"), api<Winner[]>("/api/winners")])
        .then(([e, w]) => {
          setEvents(e);
          setWinners(w);
          setError("");
          setSelectedId((cur) => (e.some((x) => x.id === cur) ? cur : (e[0]?.id ?? "")));
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const selected = events.find((e) => e.id === selectedId);
  const wonCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of winners) if (w.prize_id && w.status === "won") m.set(w.prize_id, (m.get(w.prize_id) ?? 0) + 1);
    return m;
  }, [winners]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const saveEvent = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!eventForm) return;
    const { id, ...body } = eventForm;
    void run(async () => {
      if (id) await api(`/api/events/${id}`, { method: "PATCH", json: body });
      else {
        const created = await api<DrawEvent>("/api/events", { method: "POST", json: body });
        setSelectedId(created.id);
      }
      setEventForm(null);
    });
  };

  const deleteEvent = (e: DrawEvent) => {
    if (!confirm(`ลบงาน "${e.name}" และของรางวัลทั้งหมดในงานนี้?\n(ประวัติผู้โชคดียังอยู่)`)) return;
    void run(() => api(`/api/events/${e.id}`, { method: "DELETE" }));
  };

  const addPrize = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!selected || !prizeName.trim()) return;
    void run(async () => {
      await api("/api/prizes", { method: "POST", json: { event_id: selected.id, name: prizeName, quantity: prizeQty, codes: prizeCodes } });
      setPrizeName("");
      setPrizeQty(1);
      setPrizeCodes("");
    });
  };

  const updatePrize = (p: Prize, patch: Partial<Omit<Prize, "codes">> & { codes?: string }) =>
    void run(() => api(`/api/prizes/${p.id}`, { method: "PATCH", json: patch }));

  const move = (idx: number, dir: -1 | 1) => {
    if (!selected) return;
    const list = [...selected.prizes];
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    void run(() =>
      Promise.all(list.map((p, i) => api(`/api/prizes/${p.id}`, { method: "PATCH", json: { sort_order: i } }))),
    );
  };

  const deletePrize = (p: Prize) => {
    if (!confirm(`ลบของรางวัล "${p.name}"?`)) return;
    void run(() => api(`/api/prizes/${p.id}`, { method: "DELETE" }));
  };

  const totalQty = selected?.prizes.reduce((s, p) => s + p.quantity, 0) ?? 0;
  const totalWon = selected?.prizes.reduce((s, p) => s + (wonCount.get(p.id) ?? 0), 0) ?? 0;

  return (
    <div className="relative z-10 flex w-full flex-col gap-4 px-4 pb-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">งาน & ของรางวัล</h1>
        <button className="btn-gold" onClick={() => setEventForm({ name: "", event_date: "" })}>
          ＋ สร้างงาน
        </button>
      </div>
      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3">{error}</div>}

      <div className="flex flex-col gap-4 md:flex-row">
        {/* รายการงาน */}
        <aside className="glass flex w-full flex-col gap-2 rounded-2xl p-3 md:w-72">
          {loading && <p className="p-2 text-sm text-white/50">กำลังโหลด...</p>}
          {!loading && events.length === 0 && (
            <p className="p-2 text-sm text-white/50">ยังไม่มีงาน กด “สร้างงาน” เช่น งานปีใหม่ 2570</p>
          )}
          {events.map((e) => (
            <button
              key={e.id}
              onClick={() => setSelectedId(e.id)}
              className={`rounded-xl px-3 py-2 text-left transition ${
                e.id === selectedId ? "bg-white/15 ring-1 ring-gold-400/60" : "hover:bg-white/10"
              }`}
            >
              <div className="font-medium">{e.name}</div>
              <div className="text-xs text-white/50">
                {e.event_date ? thaiDate(e.event_date) : "ไม่ระบุวันที่"} · ของรางวัล {e.prizes.length} รายการ
              </div>
            </button>
          ))}
        </aside>

        {/* ของรางวัลในงาน */}
        <section className="glass flex flex-1 flex-col gap-4 rounded-2xl p-4">
          {!selected ? (
            <p className="text-white/50">เลือกหรือสร้างงานก่อน</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-auto">
                  <h2 className="text-xl font-semibold text-gold-200">{selected.name}</h2>
                  <p className="text-sm text-white/50">
                    {selected.event_date ? thaiDate(selected.event_date) : "ไม่ระบุวันที่"} · แจกแล้ว {totalWon}/{totalQty} รางวัล
                  </p>
                </div>
                <button
                  className="btn-ghost text-sm"
                  onClick={() => setEventForm({ id: selected.id, name: selected.name, event_date: selected.event_date ?? "" })}
                >
                  แก้ไขงาน
                </button>
                <button className="btn px-3 py-2 text-sm text-rose-300 hover:bg-rose-500/20" onClick={() => deleteEvent(selected)}>
                  ลบงาน
                </button>
              </div>

              <form onSubmit={addPrize} className="flex flex-wrap gap-2">
                <input
                  className="input min-w-[200px] flex-1"
                  placeholder="ชื่อของรางวัล เช่น ทองคำ 1 สลึง"
                  value={prizeName}
                  onChange={(e) => setPrizeName(e.target.value)}
                />
                <label className="flex items-center gap-2 text-sm text-white/70">
                  จำนวน
                  <input
                    type="number"
                    min={1}
                    className="input w-24"
                    value={parsedCodes.length || prizeQty}
                    onChange={(e) => setPrizeQty(Math.max(1, Number(e.target.value) || 1))}
                    disabled={parsedCodes.length > 0}
                    title={parsedCodes.length ? "จำนวนตามรหัสที่กรอก" : undefined}
                  />
                </label>
                <input
                  className="input w-64"
                  placeholder="รหัส (ไม่บังคับ) เช่น D001-6"
                  value={prizeCodes}
                  onChange={(e) => setPrizeCodes(e.target.value)}
                  title="ใส่เป็นช่วง D001-6 หรือ D001-D006 หรือคั่นด้วยจุลภาค A1, A5, B3"
                />
                <button className="btn-gold" disabled={!prizeName.trim()}>
                  ＋ เพิ่มของรางวัล
                </button>
              </form>

              <div className="overflow-x-auto rounded-xl bg-black/20">
                <table className="w-full text-left text-sm">
                  <thead className="text-white/60">
                    <tr>
                      <th className="px-3 py-2">ลำดับ</th>
                      <th className="px-3 py-2">ของรางวัล</th>
                      <th className="px-3 py-2">จำนวน</th>
                      <th className="min-w-[220px] px-3 py-2">รหัส</th>
                      <th className="px-3 py-2">แจกแล้ว</th>
                      <th className="px-3 py-2 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.prizes.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-white/50">
                          ยังไม่มีของรางวัลในงานนี้
                        </td>
                      </tr>
                    )}
                    {selected.prizes.map((p, i) => {
                      const won = wonCount.get(p.id) ?? 0;
                      return (
                        <tr key={p.id} className="border-t border-white/5">
                          <td className="whitespace-nowrap px-3 py-2">
                            <button className="px-1 text-white/50 hover:text-white disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} aria-label="เลื่อนขึ้น">
                              ▲
                            </button>
                            <button className="px-1 text-white/50 hover:text-white disabled:opacity-20" disabled={i === selected.prizes.length - 1} onClick={() => move(i, 1)} aria-label="เลื่อนลง">
                              ▼
                            </button>
                            <span className="ml-1 text-white/60">{i + 1}</span>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              key={`${p.id}-${p.name}`}
                              className="w-full rounded-lg bg-transparent px-2 py-1 outline-none hover:bg-white/5 focus:bg-white/10"
                              defaultValue={p.name}
                              onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && updatePrize(p, { name: e.target.value })}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              key={`${p.id}-${p.quantity}`}
                              type="number"
                              min={1}
                              className="w-20 rounded-lg bg-transparent px-2 py-1 outline-none hover:bg-white/5 focus:bg-white/10"
                              defaultValue={p.quantity}
                              onBlur={(e) => Number(e.target.value) !== p.quantity && updatePrize(p, { quantity: Number(e.target.value) })}
                              disabled={p.codes.length > 0}
                              title={p.codes.length ? "จำนวนตามรหัส (ลบรหัสออกเพื่อแก้จำนวนเอง)" : undefined}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              key={`${p.id}-${p.codes.join()}`}
                              className="w-full rounded-lg bg-transparent px-2 py-1 font-mono text-xs outline-none placeholder:text-white/30 hover:bg-white/5 focus:bg-white/10"
                              placeholder="ไม่ใช้รหัส เช่น D001-6"
                              defaultValue={formatCodes(p.codes)}
                              title={p.codes.join(", ")}
                              onBlur={(e) => {
                                const next = parseCodes(e.target.value);
                                if (next.join() !== p.codes.join()) updatePrize(p, { codes: e.target.value });
                              }}
                              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <span className={won >= p.quantity ? "text-emerald-300" : "text-white/70"}>
                              {won}/{p.quantity} {won >= p.quantity && "✓"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button className="btn px-3 py-1 text-xs text-rose-300 hover:bg-rose-500/20" onClick={() => deletePrize(p)}>
                              ลบ
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-white/40">คลิกที่ชื่อ จำนวน หรือรหัสเพื่อแก้ไขได้ทันที (รหัสใส่เป็นช่วง D001-6 หรือคั่นด้วยจุลภาค และจะแจกตามลำดับ) · ลำดับนี้คือลำดับที่จะสุ่มในหน้าห้องสุ่มรางวัล</p>
            </>
          )}
        </section>
      </div>

      <Modal open={!!eventForm} onClose={() => setEventForm(null)} title={eventForm?.id ? "แก้ไขงาน" : "สร้างงาน"}>
        {eventForm && (
          <form onSubmit={saveEvent} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-white/70">ชื่องาน *</span>
              <input
                className="input"
                placeholder="เช่น งานปีใหม่ 2570, งานสงกรานต์"
                value={eventForm.name}
                onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                required
                autoFocus
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-white/70">วันที่จัดงาน</span>
              <input
                type="date"
                className="input [color-scheme:dark]"
                value={eventForm.event_date}
                onChange={(e) => setEventForm({ ...eventForm, event_date: e.target.value })}
              />
            </label>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setEventForm(null)}>
                ยกเลิก
              </button>
              <button className="btn-gold">บันทึก</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
