"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { eventLabel } from "@/lib/date";
import type { DrawEvent, Winner } from "@/lib/types";

const NO_EVENT = "__none__";

export default function WinnersPage() {
  const [list, setList] = useState<Winner[]>([]);
  const [events, setEvents] = useState<DrawEvent[]>([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      Promise.all([api<Winner[]>("/api/winners"), api<DrawEvent[]>("/api/events")])
        .then(([w, e]) => {
          setList(w);
          setEvents(e);
          setError("");
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () => (filter === "" ? list : list.filter((w) => (filter === NO_EVENT ? !w.event_id : w.event_id === filter))),
    [list, filter],
  );

  const patch = async (w: Winner, body: { status?: Winner["status"]; note?: string }) => {
    try {
      await api(`/api/winners/${w.id}`, { method: "PATCH", json: body });
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const remove = async (w: Winner) => {
    if (!confirm(`ลบผลของ "${w.employee?.name}"? คนนี้จะกลับไปมีสิทธิ์ถูกสุ่มอีกครั้ง`)) return;
    try {
      await api(`/api/winners/${w.id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const clearShown = async () => {
    const ev = events.find((e) => e.id === filter);
    if (filter === NO_EVENT) return alert("เลือก “ทุกงาน” หรือเลือกงานที่ต้องการล้างผล");
    if (!confirm(ev ? `ล้างผลการสุ่มของงาน "${ev.name}" ทั้งหมด?` : "ล้างผลการสุ่มทั้งหมดทุกงาน?")) return;
    try {
      await api(ev ? `/api/winners?event=${ev.id}` : "/api/winners", { method: "DELETE" });
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [...shown].reverse().map((w, i) =>
      [
        i + 1,
        eventLabel(w.event),
        w.prize,
        w.prize_code,
        w.prize_sponsor,
        w.employee?.dept,
        w.employee?.code,
        w.employee?.name,
        w.employee?.name_en,
        w.status === "won" ? "ได้รับรางวัล" : "สละสิทธิ์",
        w.note,
        new Date(w.created_at).toLocaleString("th-TH"),
      ]
        .map(esc)
        .join(","),
    );
    const csv = ["ลำดับ,งาน,ของรางวัล,รหัสรางวัล,ผู้สนับสนุน,แผนก,รหัสพนักงาน,ชื่อพนักงาน,Employee name,สถานะ,หมายเหตุ,เวลา", ...rows].join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "lucky-draw-winners.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  const [exporting, setExporting] = useState(false);
  /** Excel: ชีท 1 = ใครได้อะไร (เรียงตามงาน → ลำดับของรางวัล → ชิ้นที่) · ชีท 2 = ผู้สละสิทธิ์ */
  const exportExcel = async () => {
    setExporting(true);
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const evOrder = new Map(events.map((e, i) => [e.id, i]));
      const prizeOrder = new Map(events.flatMap((e) => (e.prizes ?? []).map((p) => [p.id, p.sort_order] as const)));
      const time = (w: Winner) => new Date(w.created_at).toLocaleString("th-TH");
      const head = (cols: string[]) => cols.map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#FDEAA8" }));
      const wonRows = shown
        .filter((w) => w.status === "won")
        .sort(
          (a, b) =>
            (evOrder.get(a.event_id ?? "") ?? 1e9) - (evOrder.get(b.event_id ?? "") ?? 1e9) ||
            (prizeOrder.get(a.prize_id ?? "") ?? 1e9) - (prizeOrder.get(b.prize_id ?? "") ?? 1e9) ||
            (a.prize ?? "").localeCompare(b.prize ?? "", "th") ||
            (a.prize_item ?? 1e9) - (b.prize_item ?? 1e9) ||
            a.created_at.localeCompare(b.created_at),
        );
      const lostRows = shown.filter((w) => w.status === "forfeited").sort((a, b) => a.created_at.localeCompare(b.created_at));
      const person = (w: Winner) => [w.employee?.dept ?? "", w.employee?.code ?? "", w.employee?.name ?? "", w.employee?.name_en ?? ""];
      const ev = events.find((e) => e.id === filter);
      const label = filter === "" ? "ทุกงาน" : filter === NO_EVENT ? "ไม่ระบุงาน" : (ev?.name ?? "งาน");
      const blob = await writeXlsxFile([
        {
          sheet: "ผู้ได้รับรางวัล",
          stickyRowsCount: 1,
          columns: [{ width: 7 }, { width: 18 }, { width: 32 }, { width: 12 }, { width: 22 }, { width: 18 }, { width: 14 }, { width: 28 }, { width: 28 }, { width: 24 }, { width: 20 }],
          data: [
            head(["ลำดับ", "งาน", "ของรางวัล", "รหัสรางวัล", "ผู้สนับสนุน", "แผนก", "รหัสพนักงาน", "ชื่อพนักงาน", "Employee name", "หมายเหตุ", "เวลาที่สุ่มได้"]),
            ...wonRows.map((w, i) => [i + 1, w.event?.name ?? "", w.prize ?? "", w.prize_code ?? "", w.prize_sponsor ?? "", ...person(w), w.note ?? "", time(w)]),
          ],
        },
        {
          sheet: "สละสิทธิ์",
          stickyRowsCount: 1,
          columns: [{ width: 7 }, { width: 18 }, { width: 32 }, { width: 12 }, { width: 18 }, { width: 14 }, { width: 28 }, { width: 28 }, { width: 24 }, { width: 20 }],
          data: [
            head(["ลำดับ", "งาน", "ของรางวัลที่สละ", "รหัสรางวัล", "แผนก", "รหัสพนักงาน", "ชื่อพนักงาน", "Employee name", "หมายเหตุ", "เวลาที่สุ่มได้"]),
            ...lostRows.map((w, i) => [i + 1, w.event?.name ?? "", w.prize ?? "", w.prize_code ?? "", ...person(w), w.note ?? "", time(w)]),
          ],
        },
      ]).toBlob();
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: `ผู้โชคดี_${label.replace(/[\\/:*?"<>|]/g, "-")}.xlsx` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const won = shown.filter((w) => w.status === "won").length;

  return (
    <div className="relative z-10 flex w-full flex-col gap-4 px-4 pb-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">
          ผู้โชคดี{" "}
          <span className="text-base font-normal text-white/50">
            (ได้รับรางวัล {won} · สละสิทธิ์ {shown.length - won})
          </span>
        </h1>
        <select className="input w-auto [&>option]:bg-panel" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">ทุกงาน</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {eventLabel(e)}
            </option>
          ))}
          <option value={NO_EVENT}>ไม่ระบุงาน</option>
        </select>
        <button className="btn-gold" onClick={() => void exportExcel()} disabled={!shown.length || exporting}>
          📊 {exporting ? "กำลังสร้างไฟล์..." : "Export Excel"}
        </button>
        <button className="btn-ghost" onClick={exportCsv} disabled={!shown.length}>
          📤 Export CSV
        </button>
        <button className="btn-danger" onClick={clearShown} disabled={!shown.length}>
          ล้างผล
        </button>
      </div>
      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3 text-snow">{error}</div>}
      <div className="glass overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/5 text-white/60">
            <tr>
              <th className="px-3 py-3">#</th>
              <th className="px-3 py-3">งาน</th>
              <th className="px-3 py-3">ของรางวัล</th>
              <th className="px-3 py-3">แผนก</th>
              <th className="px-3 py-3">รหัส</th>
              <th className="px-3 py-3">ชื่อพนักงาน</th>
              <th className="min-w-[200px] px-3 py-3">หมายเหตุ</th>
              <th className="px-3 py-3">เวลา</th>
              <th className="px-3 py-3 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {!loading && shown.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-white/50">
                  ยังไม่มีผู้โชคดี
                </td>
              </tr>
            )}
            {shown.map((w, i) => (
              <tr key={w.id} className={`border-t border-white/5 ${w.status === "forfeited" ? "opacity-50" : ""}`}>
                <td className="px-3 py-2 text-white/60">{shown.length - i}</td>
                <td className="px-3 py-2 text-white/70">{w.event?.name ?? "-"}</td>
                <td className="px-3 py-2">
                  {w.prize ?? "-"}
                  {w.prize_code && <span className="ml-2 rounded-md bg-pink-400/15 px-2 py-0.5 text-xs text-pink-200">{w.prize_code}</span>}
                  {w.prize_sponsor && <div className="text-xs text-emerald-300/80">🤝 {w.prize_sponsor}</div>}
                </td>
                <td className="px-3 py-2">{w.employee?.dept}</td>
                <td className="px-3 py-2 font-mono">{w.employee?.code}</td>
                <td className="px-3 py-2">
                  {w.employee?.name}
                  {w.status === "forfeited" && <span className="ml-2 rounded bg-white/10 px-2 text-xs">สละสิทธิ์</span>}
                </td>
                <td className="px-3 py-2">
                  <input
                    key={`${w.id}-${w.note ?? ""}`}
                    className="w-full rounded-lg bg-transparent px-2 py-1 outline-none placeholder:text-white/30 hover:bg-white/5 focus:bg-white/10"
                    placeholder="พิมพ์หมายเหตุ..."
                    defaultValue={w.note ?? ""}
                    onBlur={(e) => e.target.value.trim() !== (w.note ?? "") && void patch(w, { note: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-white/60">{new Date(w.created_at).toLocaleString("th-TH")}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button
                    className="btn-ghost px-3 py-1 text-xs"
                    onClick={() => void patch(w, { status: w.status === "won" ? "forfeited" : "won" })}
                  >
                    {w.status === "won" ? "สละสิทธิ์" : "คืนสิทธิ์รางวัล"}
                  </button>{" "}
                  <button className="btn px-3 py-1 text-xs text-rose-300 hover:bg-rose-500/20" onClick={() => remove(w)}>
                    ลบ
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
