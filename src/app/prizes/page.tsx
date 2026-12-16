"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { formatCodes, parseCodes } from "@/lib/prizeCodes";
import { api } from "@/lib/api";
import { thaiDate } from "@/lib/date";
import { downloadXlsx, headRow } from "@/lib/excel";
import type { DrawEvent, Prize, PrizeItem, Winner } from "@/lib/types";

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
  const [prizeSponsor, setPrizeSponsor] = useState("");
  // แก้ไขรายชิ้น
  const [itemsOf, setItemsOf] = useState<Prize | null>(null);
  const [draft, setDraft] = useState<PrizeItem[]>([]);
  const [rangeText, setRangeText] = useState("");
  const [sponsorAll, setSponsorAll] = useState("");
  const [pasteText, setPasteText] = useState("");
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
      await api("/api/prizes", { method: "POST", json: { event_id: selected.id, name: prizeName, quantity: prizeQty, codes: prizeCodes, sponsor: prizeSponsor } });
      setPrizeName("");
      setPrizeQty(1);
      setPrizeCodes("");
      setPrizeSponsor("");
    });
  };

  const updatePrize = (p: Prize, patch: Partial<Prize>) =>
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

  /** คนที่ได้ของรางวัลแต่ละชิ้น (ชิ้นที่ -> ชื่อ) */
  const holders = useMemo(() => {
    const m = new Map<string, string>();
    for (const w of winners) if (w.prize_id && w.prize_item && w.status === "won") m.set(`${w.prize_id}#${w.prize_item}`, w.employee?.name ?? "");
    return m;
  }, [winners]);

  const openItems = (p: Prize) => {
    setItemsOf(p);
    setDraft(p.items.length ? p.items.map((x) => ({ ...x })) : Array.from({ length: p.quantity }, () => ({ code: "", sponsor: "" })));
    setRangeText("");
    setSponsorAll("");
    setPasteText("");
  };
  const setRow = (i: number, patch: Partial<PrizeItem>) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const applyRange = () => {
    const codes = parseCodes(rangeText);
    if (!codes.length) return;
    setDraft((d) => {
      const next = [...d];
      codes.forEach((code, i) => (next[i] = { code, sponsor: next[i]?.sponsor ?? "" }));
      return next;
    });
  };
  const applySponsor = () => setDraft((d) => d.map((x) => ({ ...x, sponsor: sponsorAll.trim() })));
  const applyPaste = () => {
    const rows = pasteText
      .split(/\r?\n/)
      .map((l) => l.split("\t"))
      .filter((c) => c.some((v) => v.trim()))
      .map(([code = "", sponsor = ""]) => ({ code: code.trim(), sponsor: sponsor.trim() }));
    if (rows.length) setDraft(rows);
    setPasteText("");
  };
  const saveItems = () => {
    if (!itemsOf) return;
    if (!draft.length) return alert("ต้องมีอย่างน้อย 1 ชิ้น");
    void run(async () => {
      await api(`/api/prizes/${itemsOf.id}`, { method: "PATCH", json: { items: draft, quantity: draft.length } });
      setItemsOf(null);
    });
  };

  const deletePrize = (p: Prize) => {
    if (!confirm(`ลบของรางวัล "${p.name}"?`)) return;
    void run(() => api(`/api/prizes/${p.id}`, { method: "DELETE" }));
  };

  const [exporting, setExporting] = useState(false);
  /** Excel ของงานที่เลือก: ชีท 1 = สรุปของรางวัล · ชีท 2 = รายชิ้น (ใครได้ชิ้นไหน / ยังไม่แจก) */
  const exportPrizes = async () => {
    if (!selected) return;
    setExporting(true);
    try {
      const won = winners.filter((w) => w.status === "won" && w.event_id === selected.id);
      const summary = selected.prizes.map((p, i) => {
        const given = won.filter((w) => w.prize_id === p.id).length;
        const codes = p.items.map((x) => x.code).filter(Boolean);
        const sponsors = [...new Set(p.items.map((x) => x.sponsor).filter(Boolean))];
        return [i + 1, p.name, p.quantity, given, Math.max(0, p.quantity - given), codes.length ? formatCodes(codes) : "", sponsors.join(", ")];
      });
      const sum = (col: number) => summary.reduce((s, r) => s + (r[col] as number), 0);
      const bold = (value: string | number) => ({ value, fontWeight: "bold" as const });

      const units: (string | number)[][] = [];
      for (const p of selected.prizes) {
        const mine = won.filter((w) => w.prize_id === p.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
        // แยกรายชิ้น: จับคู่ตามชิ้นที่ · ไม่แยกรายชิ้น: เรียงตามลำดับที่สุ่มได้
        const holder = (n: number) => (p.items.length ? mine.find((w) => w.prize_item === n) : mine[n - 1]);
        for (let n = 1; n <= Math.max(p.quantity, p.items.length ? 0 : mine.length); n++) {
          const it = p.items[n - 1];
          const w = holder(n);
          units.push([
            units.length + 1,
            p.name,
            n,
            it?.code ?? "",
            it?.sponsor ?? "",
            w ? "แจกแล้ว" : "ยังไม่แจก",
            w?.employee?.name ?? "",
            w?.employee?.dept ?? "",
            w?.employee?.code ?? "",
          ]);
        }
      }

      await downloadXlsx(
        [
          {
            sheet: "สรุปของรางวัล",
            stickyRowsCount: 1,
            columns: [{ width: 7 }, { width: 36 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 22 }, { width: 40 }],
            data: [
              headRow(["ลำดับ", "ของรางวัล", "จำนวน", "แจกแล้ว", "คงเหลือ", "รหัสรางวัล", "ผู้สนับสนุน"]),
              ...summary,
              [null, bold("รวม"), bold(sum(2)), bold(sum(3)), bold(sum(4)), null, null],
            ],
          },
          {
            sheet: "รายชิ้น",
            stickyRowsCount: 1,
            columns: [{ width: 7 }, { width: 36 }, { width: 8 }, { width: 12 }, { width: 24 }, { width: 11 }, { width: 28 }, { width: 18 }, { width: 14 }],
            data: [headRow(["ลำดับ", "ของรางวัล", "ชิ้นที่", "รหัสรางวัล", "ผู้สนับสนุน", "สถานะ", "ผู้ได้รับ", "แผนก", "รหัสพนักงาน"]), ...units],
          },
        ],
        `ของรางวัล_${selected.name}`,
      );
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setExporting(false);
    }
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
      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3 text-snow">{error}</div>}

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
                <button className="btn-ghost text-sm" onClick={() => void exportPrizes()} disabled={!selected.prizes.length || exporting}>
                  📊 {exporting ? "กำลังสร้างไฟล์..." : "Export Excel"}
                </button>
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
                <input
                  className="input w-56"
                  placeholder="ผู้สนับสนุน (ไม่บังคับ)"
                  value={prizeSponsor}
                  onChange={(e) => setPrizeSponsor(e.target.value)}
                  title="ใส่ให้ทุกชิ้น แก้รายชิ้นทีหลังได้ที่ปุ่ม “รายชิ้น”"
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
                      <th className="min-w-[220px] px-3 py-2">รายละเอียดรายชิ้น</th>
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
                              disabled={p.items.length > 0}
                              title={p.items.length ? "จำนวนตามรายชิ้น (เพิ่ม/ลบชิ้นได้ที่ปุ่ม “รายชิ้น”)" : undefined}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <button
                              className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-white/5"
                              onClick={() => openItems(p)}
                              title="กำหนดรหัสและผู้สนับสนุนของแต่ละชิ้น"
                            >
                              <span className="min-w-0 flex-1 truncate text-xs text-white/70">{itemsSummary(p.items)}</span>
                              <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-xs">✏️ รายชิ้น</span>
                            </button>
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
              <p className="text-xs text-white/40">คลิกที่ชื่อหรือจำนวนเพื่อแก้ไขได้ทันที · กด “รายชิ้น” เพื่อกำหนดรหัสและผู้สนับสนุนของแต่ละชิ้น (แจกตามลำดับชิ้น) · ลำดับนี้คือลำดับที่จะสุ่มในหน้าห้องสุ่มรางวัล</p>
            </>
          )}
        </section>
      </div>

      <Modal open={!!itemsOf} onClose={() => setItemsOf(null)} title={`รายชิ้น: ${itemsOf?.name ?? ""}`} wide>
        {itemsOf && (
          <div className="flex flex-col gap-3 text-sm">
            <div className="grid gap-2 md:grid-cols-2">
              <div className="flex gap-2">
                <input className="input min-w-0 flex-1" placeholder="รหัสเป็นช่วง เช่น D001-6" value={rangeText} onChange={(e) => setRangeText(e.target.value)} />
                <button className="btn-ghost whitespace-nowrap" onClick={applyRange} disabled={!rangeText.trim()}>
                  ใส่รหัส
                </button>
              </div>
              <div className="flex gap-2">
                <input className="input min-w-0 flex-1" placeholder="ผู้สนับสนุนเดียวกันทุกชิ้น" value={sponsorAll} onChange={(e) => setSponsorAll(e.target.value)} />
                <button className="btn-ghost whitespace-nowrap" onClick={applySponsor}>
                  ใส่ทุกชิ้น
                </button>
              </div>
            </div>
            <details className="rounded-xl bg-white/5 px-3 py-2">
              <summary className="cursor-pointer text-white/70">📋 วางจาก Excel (2 คอลัมน์: รหัส, ผู้สนับสนุน)</summary>
              <div className="mt-2 flex flex-col gap-2">
                <textarea
                  className="input min-h-28 font-mono text-xs"
                  placeholder={"D001\tบริษัท A\nD002\tบริษัท B"}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
                <button className="btn-ghost self-end" onClick={applyPaste} disabled={!pasteText.trim()}>
                  แทนที่รายการด้วยข้อมูลที่วาง
                </button>
              </div>
            </details>
            <div className="max-h-[45vh] overflow-auto rounded-xl bg-black/20">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-panel text-white/60">
                  <tr>
                    <th className="w-12 px-3 py-2">ชิ้นที่</th>
                    <th className="px-3 py-2">รหัส</th>
                    <th className="px-3 py-2">ผู้สนับสนุน</th>
                    <th className="px-3 py-2">ผู้ได้รับ</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {draft.map((it, i) => {
                    const holder = holders.get(`${itemsOf.id}#${i + 1}`);
                    return (
                      <tr key={i} className="border-t border-white/5">
                        <td className="px-3 py-1 text-white/50">{i + 1}</td>
                        <td className="px-2 py-1">
                          <input className="input py-1 font-mono" aria-label={`รหัสชิ้นที่ ${i + 1}`} value={it.code} onChange={(e) => setRow(i, { code: e.target.value })} />
                        </td>
                        <td className="px-2 py-1">
                          <input className="input py-1" aria-label={`ผู้สนับสนุนชิ้นที่ ${i + 1}`} value={it.sponsor} onChange={(e) => setRow(i, { sponsor: e.target.value })} />
                        </td>
                        <td className="max-w-40 truncate px-3 py-1 text-xs text-emerald-300" title={holder}>
                          {holder ?? <span className="text-white/30">ยังไม่แจก</span>}
                        </td>
                        <td className="px-2 py-1">
                          <button
                            className="text-rose-300 hover:text-rose-200 disabled:opacity-20"
                            onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
                            disabled={!!holder || draft.length <= 1}
                            title={holder ? "แจกไปแล้ว ลบไม่ได้" : "ลบชิ้นนี้"}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-ghost" onClick={() => setDraft((d) => [...d, { code: "", sponsor: "" }])}>
                ＋ เพิ่มชิ้น
              </button>
              <span className="text-white/50">รวม {draft.length} ชิ้น</span>
              <div className="ml-auto flex gap-2">
                <button className="btn-ghost" onClick={() => setItemsOf(null)}>
                  ยกเลิก
                </button>
                <button className="btn-gold" onClick={saveItems}>
                  บันทึก
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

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

/** สรุปรายชิ้นสั้น ๆ: ช่วงรหัส · จำนวนผู้สนับสนุน */
function itemsSummary(items: PrizeItem[]) {
  if (!items.length) return "— ยังไม่กำหนด";
  const codes = items.map((x) => x.code).filter(Boolean);
  const sponsors = new Set(items.map((x) => x.sponsor).filter(Boolean));
  const parts = [codes.length ? formatCodes(codes) : "ไม่มีรหัส"];
  if (sponsors.size === 1) parts.push(`โดย ${[...sponsors][0]}`);
  else if (sponsors.size > 1) parts.push(`ผู้สนับสนุน ${sponsors.size} ราย`);
  return parts.join(" · ");
}
