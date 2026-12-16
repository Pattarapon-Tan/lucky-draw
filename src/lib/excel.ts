import readXlsxFile from "read-excel-file/browser";
import { normalizeEmployee } from "./clean";
import type { EmployeeInput } from "./types";
import type { Sheet } from "write-excel-file/browser";

type Field = keyof EmployeeInput;

// จับคู่หัวคอลัมน์ในไฟล์กับฟิลด์ (เทียบแบบไม่สนตัวพิมพ์/ช่องว่าง/จุด)
const HEADERS: [Field, string[]][] = [
  ["no", ["no", "ลำดับ", "ที่"]],
  ["dept", ["dept", "department", "แผนก", "ฝ่าย"]],
  ["code", ["employeecode", "empcode", "code", "รหัสพนักงาน", "รหัส"]],
  ["name_en", ["employeename", "nameen", "englishname"]],
  ["name", ["ชื่อพนักงาน", "ชื่อ", "ชื่อสกุล", "ชื่อนามสกุล", "name"]],
];
const key = (v: unknown) => String(v ?? "").toLowerCase().replace(/[\s._\-]/g, "");

export async function parseEmployeesExcel(file: File): Promise<{ rows: EmployeeInput[]; warnings: string[] }> {
  const sheets = await readXlsxFile(file);
  const data = sheets[0]?.data ?? [];
  const warnings: string[] = [];

  // หาแถวหัวตารางใน 10 แถวแรก
  let headerIdx = -1;
  let map: Partial<Record<Field, number>> = {};
  for (let i = 0; i < Math.min(10, data.length); i++) {
    const m: Partial<Record<Field, number>> = {};
    data[i].forEach((cell, col) => {
      const k = key(cell);
      for (const [field, names] of HEADERS) {
        if (m[field] === undefined && names.includes(k)) {
          m[field] = col;
          break;
        }
      }
    });
    if (m.name !== undefined || m.code !== undefined) {
      headerIdx = i;
      map = m;
      break;
    }
  }
  if (headerIdx < 0) {
    // ไม่พบหัวตาราง: ใช้ลำดับคอลัมน์ No, Dept, Employee Code, ชื่อพนักงาน
    warnings.push("ไม่พบหัวตาราง ใช้ลำดับคอลัมน์: No, Dept, Employee Code, ชื่อพนักงาน");
    map = { no: 0, dept: 1, code: 2, name: 3 };
  }
  if (map.name === undefined) {
    map.name = map.name_en;
    warnings.push("ไม่พบคอลัมน์ชื่อภาษาไทย ใช้ชื่อภาษาอังกฤษแทน");
  }

  const rows: EmployeeInput[] = [];
  for (const r of data.slice(headerIdx + 1)) {
    const get = (f: Field) => (map[f] === undefined ? null : r[map[f]!]);
    const e = normalizeEmployee({ no: get("no"), dept: get("dept"), code: get("code"), name: get("name"), name_en: get("name_en") });
    if (!e.name && e.name_en) e.name = e.name_en;
    if (!e.name && !e.code) continue;
    rows.push(e);
  }

  const seen = new Map<string, number>();
  for (const r of rows) if (r.code) seen.set(r.code, (seen.get(r.code) ?? 0) + 1);
  const dups = [...seen].filter(([, n]) => n > 1).map(([c]) => c);
  if (dups.length) warnings.push(`รหัสพนักงานซ้ำในไฟล์ ${dups.length} รหัส (จะใช้แถวสุดท้าย): ${dups.slice(0, 5).join(", ")}${dups.length > 5 ? " ..." : ""}`);
  const noName = rows.filter((r) => !r.name).length;
  if (noName) warnings.push(`มี ${noName} แถวที่ไม่มีชื่อ`);
  return { rows, warnings };
}

/** แถวหัวตาราง: ตัวหนา พื้นทอง */
export const headRow = (cols: string[]) => cols.map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#FDEAA8" }));

/** สร้างไฟล์ .xlsx แล้วดาวน์โหลด (โหลดไลบรารีเฉพาะตอนกด) */
export async function downloadXlsx(sheets: Sheet<Blob>[], name: string) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const blob = await writeXlsxFile(sheets).toBlob();
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: `${name.replace(/[\\/:*?"<>|]/g, "-")}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
