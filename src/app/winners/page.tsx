"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Winner } from "@/lib/types";

export default function WinnersPage() {
  const [list, setList] = useState<Winner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      api<Winner[]>("/api/winners")
        .then((d) => {
          setList(d);
          setError("");
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (w: Winner, status: Winner["status"]) => {
    try {
      await api(`/api/winners/${w.id}`, { method: "PATCH", json: { status } });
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

  const clearAll = async () => {
    if (!confirm("ล้างผลการสุ่มทั้งหมด ใช่ไหม?")) return;
    try {
      await api("/api/winners", { method: "DELETE" });
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [...list].reverse().map((w, i) =>
      [i + 1, w.prize, w.employee?.dept, w.employee?.code, w.employee?.name, w.employee?.name_en,
        w.status === "won" ? "ได้รับรางวัล" : "สละสิทธิ์", new Date(w.created_at).toLocaleString("th-TH")]
        .map(esc)
        .join(","),
    );
    const csv = ["ลำดับ,ของรางวัล,แผนก,รหัสพนักงาน,ชื่อพนักงาน,Employee name,สถานะ,เวลา", ...rows].join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "lucky-draw-winners.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  const won = list.filter((w) => w.status === "won").length;

  return (
    <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pb-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">
          ผู้โชคดี{" "}
          <span className="text-base font-normal text-white/50">
            (ได้รับรางวัล {won} · สละสิทธิ์ {list.length - won})
          </span>
        </h1>
        <button className="btn-ghost" onClick={exportCsv} disabled={!list.length}>
          📤 Export CSV
        </button>
        <button className="btn-danger" onClick={clearAll} disabled={!list.length}>
          ล้างผลทั้งหมด
        </button>
      </div>
      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3">{error}</div>}
      <div className="glass overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/5 text-white/60">
            <tr>
              <th className="px-4 py-3">#</th>
              <th className="px-4 py-3">ของรางวัล</th>
              <th className="px-4 py-3">แผนก</th>
              <th className="px-4 py-3">รหัส</th>
              <th className="px-4 py-3">ชื่อพนักงาน</th>
              <th className="px-4 py-3">เวลา</th>
              <th className="px-4 py-3 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {!loading && list.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-white/50">
                  ยังไม่มีผู้โชคดี
                </td>
              </tr>
            )}
            {list.map((w, i) => (
              <tr key={w.id} className={`border-t border-white/5 ${w.status === "forfeited" ? "opacity-50" : ""}`}>
                <td className="px-4 py-2 text-white/60">{list.length - i}</td>
                <td className="px-4 py-2">{w.prize ?? "-"}</td>
                <td className="px-4 py-2">{w.employee?.dept}</td>
                <td className="px-4 py-2 font-mono">{w.employee?.code}</td>
                <td className="px-4 py-2">
                  {w.employee?.name}
                  {w.status === "forfeited" && <span className="ml-2 rounded bg-white/10 px-2 text-xs">สละสิทธิ์</span>}
                </td>
                <td className="px-4 py-2 text-white/60">{new Date(w.created_at).toLocaleString("th-TH")}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <button
                    className="btn-ghost px-3 py-1 text-xs"
                    onClick={() => setStatus(w, w.status === "won" ? "forfeited" : "won")}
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
