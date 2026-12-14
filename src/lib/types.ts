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
  codes: string[]; // รหัสของรางวัลแต่ละชิ้น (ว่าง = ไม่ใช้รหัส)
};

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
  prize_code: string | null;
  event_id: string | null;
  note: string | null;
  status: "won" | "forfeited";
  created_at: string;
  employee: Employee;
  event: { name: string; event_date: string | null } | null;
};

export type Sound = { id: string; name: string; path: string; url: string; created_at: string };
