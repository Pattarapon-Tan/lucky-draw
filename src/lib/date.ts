/** แสดงวันที่แบบไทย เช่น 31 ธ.ค. 2569 */
export const thaiDate = (d: string | null | undefined) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "";

export const eventLabel = (e: { name: string; event_date: string | null } | null | undefined) =>
  e ? `${e.name}${e.event_date ? ` (${thaiDate(e.event_date)})` : ""}` : "";
