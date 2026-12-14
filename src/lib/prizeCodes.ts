const MAX_CODES = 1000;

/**
 * แปลงข้อความเป็นรายการรหัสของรางวัล คั่นด้วย , ; เว้นวรรค หรือขึ้นบรรทัดใหม่ และใช้ช่วงได้ เช่น
 * "D001-6" → D001..D006, "D001-D006" → D001..D006, "A1, A5, B3" → A1, A5, B3
 */
export function parseCodes(input: string | string[] | null | undefined): string[] {
  const text = Array.isArray(input) ? input.join(",") : (input ?? "");
  const out: string[] = [];
  for (const part of text.replace(/\s*-\s*/g, "-").split(/[\s,;]+/).filter(Boolean)) {
    const m = part.match(/^(.*?)(\d+)-(.*?)(\d+)$/);
    const from = m ? Number(m[2]) : NaN;
    const to = m ? Number(m[4]) : NaN;
    if (m && (m[3] === "" || m[3] === m[1]) && to >= from && to - from < MAX_CODES) {
      for (let n = from; n <= to; n++) out.push(m[1] + String(n).padStart(m[2].length, "0"));
    } else out.push(part);
  }
  return [...new Set(out)].slice(0, MAX_CODES);
}

/** ย่อรายการรหัสกลับเป็นข้อความสั้น ๆ เช่น [D001..D006] → "D001-D006" */
export function formatCodes(codes: string[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < codes.length) {
    const m = codes[i].match(/^(.*?)(\d+)$/);
    let j = i;
    if (m) {
      while (j + 1 < codes.length) {
        const n = codes[j + 1].match(/^(.*?)(\d+)$/);
        if (!n || n[1] !== m[1] || n[2].length !== m[2].length || Number(n[2]) !== Number(m[2]) + (j + 1 - i)) break;
        j++;
      }
    }
    parts.push(j - i >= 2 ? `${codes[i]}-${codes[j]}` : codes.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return parts.join(", ");
}

/** ทำความสะอาดรายชิ้นจาก client: ตัดช่องว่าง ตัดแถวว่างท้ายรายการ */
export function normalizeItems(input: unknown): { code: string; sponsor: string }[] {
  if (!Array.isArray(input)) return [];
  const items = input.slice(0, MAX_CODES).map((x) => ({
    code: String((x as { code?: unknown })?.code ?? "").replace(/\s+/g, " ").trim().slice(0, 100),
    sponsor: String((x as { sponsor?: unknown })?.sponsor ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
  }));
  while (items.length && !items.at(-1)!.code && !items.at(-1)!.sponsor) items.pop();
  return items;
}
