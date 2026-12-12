export type Employee = {
  id: string;
  no: number | null;
  dept: string;
  code: string | null;
  name: string;
  name_en: string | null;
};

export type EmployeeInput = Omit<Employee, "id">;

export type Winner = {
  id: string;
  prize: string | null;
  status: "won" | "forfeited";
  created_at: string;
  employee: Employee;
};
