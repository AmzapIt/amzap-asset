import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { query } from "@/lib/db";
import IssueWizard from "./IssueWizard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// จ่ายของ: เลือกของจากคลัง → ให้ใคร → ตรวจแล้วบันทึก (ไม่มีใบขอเบิก ไม่มีขั้นอนุมัติ)
export default async function IssuePage({ searchParams }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const account = (await query("SELECT role, is_active, must_change_password FROM public.app_accounts WHERE id=$1", [session.user.id])).rows[0];
  if (!account?.is_active || account.must_change_password || !["Admin", "IT Staff"].includes(account.role)) redirect("/");

  const [assets, users, locations, departments, today] = await Promise.all([
    query(`SELECT a.id::text, a.asset_code, a.asset_name, a.brand, a.model, a.serial_number,
             t.name AS type, c.name AS category, public.location_label(a.location_id) AS stock_name
           FROM public.assets a
           JOIN public.locations stock ON stock.id=a.location_id AND stock.is_stock
           LEFT JOIN public.asset_types t ON t.id=a.asset_type_id
           LEFT JOIN public.asset_categories c ON c.id=t.category_id
           WHERE a.status='In Stock'
             AND NOT EXISTS (SELECT 1 FROM public.asset_assignments x WHERE x.asset_id=a.id AND x.returned_date IS NULL)
           ORDER BY a.asset_code`),
    query(`SELECT u.id::text, u.employee_code, u.full_name, u.nickname, u.position, u.department_id::text, u.location_id::text,
             u.is_active, l.name AS location_name, d.name AS department_name
           FROM public."user" u
           LEFT JOIN public.locations l ON l.id=u.location_id
           LEFT JOIN public.departments d ON d.id=u.department_id
           WHERE u.is_active ORDER BY u.full_name`),
    query("SELECT id::text, public.location_label(id) AS name FROM public.locations WHERE is_active AND NOT is_stock ORDER BY public.location_label(id)"),
    query("SELECT id::text, name FROM public.departments WHERE is_active ORDER BY name"),
    query("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date::text AS today"),
  ]);

  // ?assetIds=1,2 เลือกของไว้ล่วงหน้า (เช่น กดจ่ายจากหน้ารายละเอียด)
  const params = await searchParams;
  const wanted = typeof params?.assetIds === "string" ? params.assetIds.split(",") : [];
  const initialAssetIds = assets.rows.filter((asset) => wanted.includes(asset.id)).map((asset) => asset.id);

  return (
    <IssueWizard
      assets={assets.rows}
      users={users.rows}
      locations={locations.rows}
      departments={departments.rows}
      today={today.rows[0].today}
      initialAssetIds={initialAssetIds}
    />
  );
}
