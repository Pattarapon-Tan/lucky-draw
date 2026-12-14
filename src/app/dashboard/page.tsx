"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { eventLabel } from "@/lib/date";
import type { DrawEvent, Employee, Winner } from "@/lib/types";

// สีแท่งตามธีม (--viz-* ใน globals.css) — กราฟละ 1 ชุดข้อมูล จึงไม่ต้องมี legend
const C_DEPT = "var(--viz-1)";
const C_PRIZE = "var(--viz-2)";
const C_SPONSOR = "var(--viz-3)";
const NO_DEPT = "ไม่ระบุแผนก";
const ALL = "__all__";

type Row = { key: string; label: string; value: number; max: number; text: string; sub?: string; tip: string[]; dim?: boolean };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

function Bars({ rows, color, empty }: { rows: Row[]; color: string; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-white/40">{empty}</p>;
  return (
    <ul className="flex flex-col gap-[2px]">
      {rows.map((r) => (
        <li
          key={r.key}
          tabIndex={0}
          className={`group relative grid grid-cols-[minmax(0,6.5rem)_1fr_6.5rem] sm:grid-cols-[minmax(0,11rem)_1fr_7.5rem] items-center gap-3 rounded-lg px-2 py-1.5 outline-none hover:bg-white/5 focus-visible:bg-white/10 ${r.dim ? "opacity-50" : ""}`}
        >
          <span className="truncate text-sm" title={r.label}>
            {r.label}
          </span>
          <span className="h-3.5 rounded-r-[4px] bg-white/[0.06]">
            <span
              className="block h-full rounded-r-[4px] transition-[width] duration-500"
              style={{ width: `${r.max ? (r.value / r.max) * 100 : 0}%`, background: color }}
            />
          </span>
          <span className="text-right text-sm tabular-nums">
            {r.text}
            {r.sub && <span className="ml-1.5 text-xs text-white/50">{r.sub}</span>}
          </span>
          <div className="pointer-events-none invisible absolute bottom-full left-1/3 z-30 mb-1 max-w-[22rem] rounded-xl border border-white/15 bg-panel/95 px-3 py-2 text-xs shadow-xl group-hover:visible group-focus-visible:visible">
            <div className="mb-1 font-semibold">{r.label}</div>
            {r.tip.map((t, i) => (
              <div key={i} className="text-white/70">
                {t}
              </div>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, note, children, className = "" }: { title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`glass flex min-w-0 flex-col gap-3 rounded-2xl p-4 ${className}`}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <span className="text-xs text-white/50">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="glass flex flex-col gap-1 rounded-2xl px-4 py-3">
      <span className="text-xs text-white/60">{label}</span>
      <span className="text-3xl font-bold tabular-nums text-gold-200">{value}</span>
      {sub && <span className="text-xs text-white/50">{sub}</span>}
    </div>
  );
}

export default function DashboardPage() {
  const [winners, setWinners] = useState<Winner[]>([]);
  const [events, setEvents] = useState<DrawEvent[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [sort, setSort] = useState<"count" | "rate">("count");
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      Promise.all([api<Winner[]>("/api/winners"), api<DrawEvent[]>("/api/events"), api<Employee[]>("/api/employees")])
        .then(([w, e, emp]) => {
          setWinners(w);
          setEvents(e);
          setEmployees(emp);
          setError("");
        })
        .catch((e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000); // อัปเดตอัตโนมัติระหว่างงาน
    return () => clearInterval(t);
  }, [load]);

  // ค่าเริ่มต้น = งานล่าสุด
  const eventId = pick ?? events[0]?.id ?? ALL;

  const data = useMemo(() => {
    const inEvent = eventId === ALL ? winners : winners.filter((w) => w.event_id === eventId);
    const won = inEvent.filter((w) => w.status === "won");
    const forfeited = inEvent.length - won.length;
    const prizes = (eventId === ALL ? events : events.filter((e) => e.id === eventId)).flatMap((e) => e.prizes ?? []);

    // แผนก
    const head = new Map<string, number>();
    for (const e of employees) head.set(e.dept || NO_DEPT, (head.get(e.dept || NO_DEPT) ?? 0) + 1);
    const byDept = new Map<string, Winner[]>();
    for (const w of won) {
      const d = w.employee?.dept || NO_DEPT;
      byDept.set(d, [...(byDept.get(d) ?? []), w]);
    }
    const depts = [...new Set([...head.keys(), ...byDept.keys()])].map((d) => {
      const list = byDept.get(d) ?? [];
      const n = head.get(d) ?? 0;
      return { d, wins: list.length, n, rate: pct(list.length, n), list };
    });

    // ของรางวัล
    const given = new Map<string, number>();
    for (const w of won) if (w.prize_id) given.set(w.prize_id, (given.get(w.prize_id) ?? 0) + 1);
    const prizeRows = prizes.map((p) => ({ p, given: Math.min(given.get(p.id) ?? 0, p.quantity) }));
    const totalUnits = prizes.reduce((s, p) => s + p.quantity, 0);
    const givenUnits = prizeRows.reduce((s, r) => s + r.given, 0);
    const manual = won.filter((w) => !w.prize_id).length;

    // ผู้สนับสนุน
    const sp = new Map<string, { total: number; given: number }>();
    const bump = (k: string, f: "total" | "given") => {
      const v = sp.get(k) ?? { total: 0, given: 0 };
      v[f]++;
      sp.set(k, v);
    };
    for (const p of prizes) for (const it of p.items ?? []) if (it.sponsor) bump(it.sponsor, "total");
    for (const w of won) if (w.prize_sponsor) bump(w.prize_sponsor, "given");

    return { won, forfeited, depts, head, prizeRows, totalUnits, givenUnits, manual, sponsors: [...sp] };
  }, [winners, events, employees, eventId]);

  const deptRows: Row[] = useMemo(() => {
    const list = [...data.depts].sort((a, b) =>
      sort === "rate" ? b.rate - a.rate || b.wins - a.wins : b.wins - a.wins || b.rate - a.rate || a.d.localeCompare(b.d, "th"),
    );
    const max = Math.max(1, ...list.map((x) => (sort === "rate" ? x.rate : x.wins)));
    return list.map((x) => ({
      key: x.d,
      label: x.d,
      value: sort === "rate" ? x.rate : x.wins,
      max,
      text: sort === "rate" ? `${x.rate}%` : `${x.wins} คน`,
      sub: sort === "rate" ? `${x.wins}/${x.n}` : x.n ? `${x.rate}%` : undefined,
      dim: x.wins === 0,
      tip: [
        `ได้รางวัล ${x.wins} คน จากพนักงาน ${x.n} คน (${x.rate}%)`,
        ...x.list.slice(0, 8).map((w) => `• ${w.employee?.name ?? "-"} — ${w.prize ?? "-"}${w.prize_code ? ` (${w.prize_code})` : ""}`),
        ...(x.list.length > 8 ? [`และอีก ${x.list.length - 8} คน`] : []),
      ],
    }));
  }, [data.depts, sort]);

  const prizeRows: Row[] = data.prizeRows.map(({ p, given }) => ({
    key: p.id,
    label: p.name,
    value: given,
    max: p.quantity,
    text: `${given}/${p.quantity}`,
    sub: given >= p.quantity && p.quantity > 0 ? "✓ หมด" : `เหลือ ${p.quantity - given}`,
    dim: given >= p.quantity,
    tip: [`แจกแล้ว ${given} จาก ${p.quantity} ชิ้น (${pct(given, p.quantity)}%)`],
  }));

  const spMax = Math.max(1, ...data.sponsors.map(([, v]) => Math.max(v.total, v.given)));
  const sponsorRows: Row[] = [...data.sponsors]
    .sort((a, b) => b[1].total - a[1].total || b[1].given - a[1].given)
    .map(([name, v]) => ({
      key: name,
      label: name,
      value: v.given,
      max: spMax,
      text: `${v.given}/${v.total || v.given}`,
      sub: "ชิ้น",
      tip: [`สนับสนุน ${v.total || v.given} ชิ้น · แจกแล้ว ${v.given} ชิ้น`],
    }));

  const deptsTotal = data.depts.length;
  const deptsWon = data.depts.filter((d) => d.wins > 0).length;
  const headTotal = employees.length;
  const top = [...data.depts].sort((a, b) => b.wins - a.wins)[0];

  return (
    <div className="relative z-10 flex w-full flex-col gap-4 px-4 pb-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">📊 Dashboard</h1>
        <select className="input w-auto [&>option]:bg-panel" value={eventId} onChange={(e) => setPick(e.target.value)}>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {eventLabel(e)}
            </option>
          ))}
          <option value={ALL}>ทุกงาน</option>
        </select>
        <button className="btn-ghost" onClick={() => void load()}>
          🔄 รีเฟรช
        </button>
      </div>
      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3 text-snow">{error}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="ผู้ได้รับรางวัล" value={data.won.length} sub={`${pct(data.won.length, headTotal)}% ของพนักงาน ${headTotal} คน`} />
        <Stat
          label="ของรางวัลแจกแล้ว"
          value={`${data.givenUnits}/${data.totalUnits}`}
          sub={`${pct(data.givenUnits, data.totalUnits)}%${data.manual ? ` · พิมพ์ชื่อเอง ${data.manual}` : ""}`}
        />
        <Stat label="ของรางวัลคงเหลือ" value={data.totalUnits - data.givenUnits} sub="ชิ้น" />
        <Stat label="แผนกที่ได้รางวัล" value={`${deptsWon}/${deptsTotal}`} sub={`ยังไม่ได้ ${deptsTotal - deptsWon} แผนก`} />
        <Stat label="แผนกที่ได้มากสุด" value={top?.wins ? top.wins : "-"} sub={top?.wins ? top.d : "ยังไม่มี"} />
        <Stat label="สละสิทธิ์" value={data.forfeited} sub="ครั้ง" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          className="lg:row-span-2"
          title="ผู้ได้รับรางวัลตามแผนก"
          note={
            <span className="inline-flex gap-1">
              {(["count", "rate"] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setSort(k)}
                  className={`rounded-full px-3 py-0.5 ${sort === k ? "bg-white/15 text-gold-200" : "hover:bg-white/10"}`}
                >
                  {k === "count" ? "เรียงตามจำนวนคน" : "เรียงตาม % ของแผนก"}
                </button>
              ))}
            </span>
          }
        >
          <p className="-mt-1 text-xs text-white/45">
            % = ผู้ได้รางวัล ÷ จำนวนพนักงานในแผนก (แผนกใหญ่มักได้มากกว่า ดู % เพื่อเทียบอย่างยุติธรรม) · แผนกสีจาง = ยังไม่ได้รางวัล
          </p>
          <Bars rows={deptRows} color={C_DEPT} empty="ยังไม่มีข้อมูลพนักงาน" />
        </Panel>

        <Panel title="ของรางวัล" note="แจกแล้ว / ทั้งหมด">
          <Bars rows={prizeRows} color={C_PRIZE} empty="ยังไม่มีของรางวัลในงานนี้" />
        </Panel>

        <Panel title="ผู้สนับสนุน" note="แจกแล้ว / ที่สนับสนุน (ชิ้น)">
          <Bars rows={sponsorRows} color={C_SPONSOR} empty="ยังไม่ได้ระบุผู้สนับสนุนในรายชิ้น" />
        </Panel>

        <Panel title="ผู้โชคดีล่าสุด" className="lg:col-span-2">
          {data.won.length === 0 ? (
            <p className="py-6 text-center text-sm text-white/40">ยังไม่มีผู้โชคดี</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {data.won.slice(0, 8).map((w) => (
                <li key={w.id} className="min-w-0 rounded-xl bg-white/5 px-3 py-2">
                  <div className="truncate font-semibold" title={w.employee?.name}>
                    {w.employee?.name ?? "-"}
                  </div>
                  <div className="truncate text-xs text-sky-200/80">{w.employee?.dept || NO_DEPT}</div>
                  <div className="truncate text-xs text-white/60">
                    🎁 {w.prize ?? "-"}
                    {w.prize_code && <span className="ml-1 text-pink-200">({w.prize_code})</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
