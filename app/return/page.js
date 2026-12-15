import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { query } from "@/lib/db";
import ReturnWizard from "./ReturnWizard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// รับคืน: เลือกของที่คืน → สภาพและคลัง → ตรวจแล้วบันทึก
export default async function ReturnPage({ searchParams }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const account = (await query("SELECT role, is_active, must_change_password FROM public.app_accounts WHERE id=$1", [session.user.id])).rows[0];
  if (!account?.is_active || account.must_change_password || !["Admin", "IT Staff"].includes(account.role)) redirect("/");

  const [assets, users, stocks, today] = await Promise.all([
    // ของที่ใช้งานอยู่ = มี Assignment ที่ยังไม่คืน หรือข้อมูลเก่าสถานะ In Use ที่ไม่มี Assignment
    query(`SELECT a.id::text, a.asset_code, a.asset_name, a.brand, a.model, a.serial_number,
             t.name AS type, c.name AS category, public.location_label(a.location_id) AS location_name,
             x.id::text AS assignment_id, x.assigned_to::text AS holder_id, x.assignment_type, x.assigned_date::text AS assigned_date,
             u.full_name AS holder_name, u.nickname AS holder_nickname,
             COALESCE(c.default_stock_location_id, s.it_stock_location_id)::text AS default_stock_id
           FROM public.assets a
           LEFT JOIN public.asset_types t ON t.id=a.asset_type_id
           LEFT JOIN public.asset_categories c ON c.id=t.category_id
           LEFT JOIN public.asset_assignments x ON x.asset_id=a.id AND x.returned_date IS NULL
           LEFT JOIN public."user" u ON u.id=x.assigned_to
           LEFT JOIN public.asset_inventory_settings s ON s.singleton
           WHERE x.id IS NOT NULL OR a.status='In Use'
           ORDER BY a.asset_code`),
    query(`SELECT u.id::text, u.employee_code, u.full_name, u.nickname, u.is_active
           FROM public."user" u ORDER BY u.is_active DESC, u.full_name`),
    query("SELECT id::text, public.location_label(id) AS name FROM public.locations WHERE is_stock AND is_active ORDER BY id"),
    query("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date::text AS today"),
  ]);

  // ?userId= เปิดมาพร้อมพนักงาน · ?assetIds=1,2 เลือกของไว้ล่วงหน้า
  const params = await searchParams;
  const initialUserId = typeof params?.userId === "string" && users.rows.some((user) => user.id === params.userId) ? params.userId : "";
  const wanted = typeof params?.assetIds === "string" ? params.assetIds.split(",") : [];
  const initialAssetIds = assets.rows.filter((asset) => wanted.includes(asset.id)).map((asset) => asset.id);

  return (
    <ReturnWizard
      assets={assets.rows}
      users={users.rows}
      stocks={stocks.rows}
      today={today.rows[0].today}
      initialUserId={initialUserId}
      initialAssetIds={initialAssetIds}
    />
  );
}
