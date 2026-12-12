"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { api } from "@/lib/api";
import { parseEmployeesExcel } from "@/lib/excel";
import type { Employee, EmployeeInput } from "@/lib/types";

const empty: EmployeeInput = { no: null, dept: "", code: "", name: "", name_en: "" };

export default function EmployeesPage() {
  const [list, setList] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");

  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeInput>(empty);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [preview, setPreview] = useState<{ rows: EmployeeInput[]; warnings: string[]; file: string } | null>(null);
  const [mode, setMode] = useState<"replace" | "upsert">("replace");
  const [importing, setImporting] = useState(false);

  const load = useCallback(
    () =>
      api<Employee[]>("/api/employees")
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

  const depts = useMemo(() => [...new Set(list.map((e) => e.dept).filter(Boolean))].sort(), [list]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return list.filter(
      (e) =>
        (!dept || e.dept === dept) &&
        (!s || [e.name, e.name_en, e.code, e.dept].some((v) => v?.toLowerCase().includes(s))),
    );
  }, [list, q, dept]);

  const openForm = (e: Employee | null) => {
    setEditing(e);
    const nextNo = Math.max(0, ...list.map((x) => x.no ?? 0)) + 1;
    setForm(e ? { ...e, code: e.code ?? "", name_en: e.name_en ?? "" } : { ...empty, no: nextNo });
    setFormOpen(true);
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSaving(true);
    try {
      if (editing) await api(`/api/employees/${editing.id}`, { method: "PATCH", json: form });
      else await api("/api/employees", { method: "POST", json: form });
      setFormOpen(false);
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (e: Employee) => {
    if (!confirm(`ลบ "${e.name}" ใช่ไหม?\n(ผลการสุ่มของคนนี้จะถูกลบด้วย)`)) return;
    try {
      await api(`/api/employees/${e.id}`, { method: "DELETE" });
      setList((l) => l.filter((x) => x.id !== e.id));
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const removeAll = async () => {
    if (!confirm(`ลบพนักงานทั้งหมด ${list.length} คน และผลการสุ่มทั้งหมด ใช่ไหม?`)) return;
    try {
      await api("/api/employees", { method: "DELETE" });
      await load();
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = await parseEmployeesExcel(file);
      setPreview({ ...r, file: file.name });
    } catch (e) {
      alert(`อ่านไฟล์ไม่สำเร็จ: ${(e as Error).message}`);
    }
  };

  const doImport = async () => {
    if (!preview) return;
    if (mode === "replace" && list.length && !confirm("โหมดแทนที่จะลบรายชื่อเดิมและผลการสุ่มทั้งหมด ยืนยันไหม?")) return;
    setImporting(true);
    try {
      const r = await api<{ imported: number }>("/api/employees/import", {
        method: "POST",
        json: { mode, rows: preview.rows },
      });
      alert(`นำเข้าสำเร็จ ${r.imported} รายการ`);
      setImportOpen(false);
      setPreview(null);
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const field = (k: keyof EmployeeInput, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-white/70">{label}</span>
      <input
        className="input"
        value={form[k] ?? ""}
        onChange={(e) =>
          setForm((f) => ({ ...f, [k]: k === "no" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value }))
        }
        {...props}
      />
    </label>
  );

  return (
    <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pb-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">
          รายชื่อพนักงาน <span className="text-base font-normal text-white/50">({list.length.toLocaleString()} คน)</span>
        </h1>
        <button className="btn-gold" onClick={() => openForm(null)}>
          ＋ เพิ่มพนักงาน
        </button>
        <button className="btn-ghost" onClick={() => { setPreview(null); setImportOpen(true); }}>
          📥 Import Excel
        </button>
        <button className="btn-danger" onClick={removeAll} disabled={!list.length}>
          ลบทั้งหมด
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <input className="input max-w-sm" placeholder="🔍 ค้นหาชื่อ / รหัส / แผนก" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-xs [&>option]:bg-[#1b0f3a]" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">ทุกแผนก ({depts.length})</option>
          {depts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        {(q || dept) && <span className="self-center text-sm text-white/50">พบ {filtered.length} คน</span>}
      </div>

      {error && <div className="rounded-xl bg-rose-600/80 px-4 py-3">{error}</div>}

      <div className="glass overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/5 text-white/60">
            <tr>
              <th className="px-4 py-3">No.</th>
              <th className="px-4 py-3">Dept.</th>
              <th className="px-4 py-3">Employee Code</th>
              <th className="px-4 py-3">ชื่อพนักงาน</th>
              <th className="px-4 py-3 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-white/50">
                  กำลังโหลด...
                </td>
              </tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-white/50">
                  ยังไม่มีข้อมูล ลองกด “Import Excel”
                </td>
              </tr>
            )}
            {filtered.map((e) => (
              <tr key={e.id} className="border-t border-white/5 hover:bg-white/5">
                <td className="px-4 py-2 text-white/60">{e.no ?? "-"}</td>
                <td className="px-4 py-2">{e.dept}</td>
                <td className="px-4 py-2 font-mono">{e.code}</td>
                <td className="px-4 py-2">
                  {e.name}
                  {e.name_en && <div className="text-xs text-white/40">{e.name_en}</div>}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <button className="btn-ghost px-3 py-1 text-xs" onClick={() => openForm(e)}>
                    แก้ไข
                  </button>{" "}
                  <button className="btn px-3 py-1 text-xs text-rose-300 hover:bg-rose-500/20" onClick={() => remove(e)}>
                    ลบ
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? "แก้ไขพนักงาน" : "เพิ่มพนักงาน"}>
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-3">
            {field("no", "No.", { type: "number" })}
            <div className="col-span-2">{field("dept", "Dept.", { list: "dept-list" })}</div>
          </div>
          <datalist id="dept-list">
            {depts.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
          {field("code", "Employee Code")}
          {field("name", "ชื่อพนักงาน *", { required: true })}
          {field("name_en", "ชื่อภาษาอังกฤษ (ไม่บังคับ)")}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setFormOpen(false)}>
              ยกเลิก
            </button>
            <button className="btn-gold" disabled={saving}>
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import Excel" wide>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-white/60">
            รองรับไฟล์ .xlsx ที่มีคอลัมน์ <b>No., Dept., Employee Code, ชื่อพนักงาน</b> (และ Employee name ถ้ามี)
          </p>
          <input
            type="file"
            accept=".xlsx"
            className="input file:mr-3 file:rounded-lg file:border-0 file:bg-gold-400 file:px-3 file:py-1 file:text-[#2a1458]"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          {preview && (
            <>
              <div className="text-sm">
                ไฟล์ <b>{preview.file}</b>: พบ <b className="text-gold-300">{preview.rows.length}</b> รายการ
              </div>
              {preview.warnings.map((w) => (
                <div key={w} className="rounded-lg bg-amber-500/20 px-3 py-2 text-sm text-amber-200">
                  ⚠️ {w}
                </div>
              ))}
              <div className="max-h-64 overflow-auto rounded-xl bg-black/20">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#1b0f3a] text-white/60">
                    <tr>
                      <th className="px-3 py-2">No.</th>
                      <th className="px-3 py-2">Dept.</th>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">ชื่อพนักงาน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 50).map((r, i) => (
                      <tr key={i} className="border-t border-white/5">
                        <td className="px-3 py-1">{r.no}</td>
                        <td className="px-3 py-1">{r.dept}</td>
                        <td className="px-3 py-1 font-mono">{r.code}</td>
                        <td className="px-3 py-1">{r.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.rows.length > 50 && (
                  <div className="px-3 py-2 text-center text-xs text-white/40">... และอีก {preview.rows.length - 50} รายการ</div>
                )}
              </div>
              <div className="flex flex-col gap-2 text-sm">
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="radio" className="accent-amber-400" checked={mode === "replace"} onChange={() => setMode("replace")} />
                  แทนที่ทั้งหมด (ลบรายชื่อเดิมและผลการสุ่มเดิม)
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="radio" className="accent-amber-400" checked={mode === "upsert"} onChange={() => setMode("upsert")} />
                  เพิ่ม/อัปเดต (ถ้ารหัสพนักงานซ้ำจะอัปเดตข้อมูล ผลการสุ่มเดิมยังอยู่)
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button className="btn-ghost" onClick={() => setImportOpen(false)}>
                  ยกเลิก
                </button>
                <button className="btn-gold" onClick={doImport} disabled={importing || !preview.rows.length}>
                  {importing ? "กำลังนำเข้า..." : `นำเข้า ${preview.rows.length} รายการ`}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
