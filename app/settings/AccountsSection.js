import { query } from "@/lib/db";
import AccountManager from "./AccountManager";

// แท็บ "บัญชีผู้ใช้" ใน Settings (ต้องมีสิทธิ์ account.manage · หน้า Settings ตรวจก่อนเรียก)
// ไม่ select password_hash ไปหน้าเว็บ
export default async function AccountsSection({ currentAccountId }) {
  const [accountResult, employeeResult, roleResult] = await Promise.all([
    query(`
      SELECT
        a.id::text AS id,
        a.email,
        a.username,
        a.display_name,
        a.role,
        a.is_active,
        a.user_id::text AS user_id,
        a.must_change_password,
        a.created_at::text AS created_at,
        a.updated_at::text AS updated_at,
        u.employee_code,
        u.full_name AS employee_name,
        u.nickname AS employee_nickname,
        u.is_active AS employee_is_active
      FROM public.app_accounts a
      LEFT JOIN public."user" u ON u.id = a.user_id
      ORDER BY a.is_active DESC, a.display_name ASC, a.id ASC
    `),
    query(`
      SELECT
        u.id::text AS id,
        u.employee_code,
        u.full_name,
        u.nickname,
        u.is_active,
        d.name AS department_name,
        l.name AS location_name
      FROM public."user" u
      LEFT JOIN public.departments d ON d.id = u.department_id
      LEFT JOIN public.locations l ON l.id = u.location_id
      ORDER BY u.is_active DESC, u.full_name ASC
    `),
    query("SELECT name FROM public.roles ORDER BY (name = 'Admin') DESC, is_system DESC, created_at, id"),
  ]);

  return (
    <AccountManager
      initialAccounts={accountResult.rows}
      employees={employeeResult.rows}
      currentAccountId={currentAccountId}
      roles={roleResult.rows.map((row) => row.name)}
    />
  );
}
