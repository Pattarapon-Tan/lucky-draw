export type Employee = {
  id: string;
  no: number | null;
  dept: string;
  code: string | null;
  name: string;
  name_en: string | null;
};

export type EmployeeInput = Omit<Employee, "id">;

export type Prize = {
  id: string;
  event_id: string;
  name: string;
  quantity: number;
  sort_order: number;
  items: PrizeItem[]; // รายชิ้น (ว่าง = ไม่แยกรายชิ้น)
};

/** ของรางวัล 1 ชิ้น */
export type PrizeItem = { code: string; sponsor: string };

export type DrawEvent = {
  id: string;
  name: string;
  event_date: string | null;
  prizes: Prize[];
};

export type Winner = {
  id: string;
  prize: string | null;
  prize_id: string | null;
  prize_item: number | null; // ชิ้นที่ได้ (เริ่มที่ 1)
  prize_code: string | null;
  prize_sponsor: string | null;
  event_id: string | null;
  note: string | null;
  status: "won" | "forfeited";
  created_at: string;
  employee: Employee;
  event: { name: string; event_date: string | null } | null;
};

export type Sound = { id: string; name: string; path: string; url: string; created_at: string };
