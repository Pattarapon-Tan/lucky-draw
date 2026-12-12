import type { EmployeeInput } from "./types";

export const clean = (v: unknown) =>
  v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim();

export function normalizeEmployee(raw: Partial<Record<keyof EmployeeInput, unknown>>): EmployeeInput {
  const noStr = clean(raw.no);
  const no = noStr === "" ? null : Number.parseInt(noStr, 10);
  return {
    no: Number.isFinite(no) ? no : null,
    dept: clean(raw.dept),
    code: clean(raw.code).toUpperCase() || null,
    name: clean(raw.name),
    name_en: clean(raw.name_en) || null,
  };
}
