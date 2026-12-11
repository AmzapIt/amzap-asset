import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { query } from "@/lib/db";
import { getReportAssets } from "@/lib/asset-report";
import LabelChecklist from "./LabelChecklist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "AMZAP - ติดสติ๊กเกอร์" };

// รายการเครื่องที่ต้องพิมพ์ป้ายด้วยเครื่องพิมพ์ label แล้วติด · ระบบไม่ได้พิมพ์สติ๊กเกอร์เองแล้ว
// ผู้ถือ/สถานที่ใช้ข้อมูลชุดเดียวกับหน้ารายการ Asset (getReportAssets)
export default async function LabelsPage({ searchParams }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const account = (await query(
    `SELECT role, is_active, must_change_password
       FROM public.app_accounts WHERE id=$1 LIMIT 1`,
    [session.user.id],
  )).rows[0];
  if (!account?.is_active || account.must_change_password ||
      !["Admin", "IT Staff"].includes(account.role)) {
    redirect("/");
  }

  const [assets, prints] = await Promise.all([
    getReportAssets(),
    query(
      // นับเฉพาะสติ๊กเกอร์ของรหัสปัจจุบัน: เมื่อเปลี่ยนรหัส เครื่องจะกลับเป็น "ยังไม่ติด"
      `SELECT p.asset_id::text AS id, COUNT(*)::int AS print_count,
              BOOL_OR(b.source='existing') AS has_existing_label,
              to_char(MAX(p.printed_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS last_printed_at
         FROM public.asset_label_prints p
         JOIN public.asset_label_print_batches b ON b.id=p.batch_id
         JOIN public.assets current_code ON current_code.id=p.asset_id AND current_code.asset_code=p.asset_code
        GROUP BY p.asset_id`,
    ),
  ]);
  const printed = new Map(prints.rows.map((row) => [row.id, row]));
  const rows = assets.map((asset) => ({
    id: asset.id,
    asset_code: asset.asset_code,
    asset_name: asset.asset_name,
    asset_type: asset.asset_type,
    brand: asset.brand,
    model: asset.model,
    serial_number: asset.serial_number,
    status: asset.status,
    location: asset.location,
    holder_name: asset.is_shared
      ? `ส่วนกลาง${asset.shared_department ? ` · ${asset.shared_department}` : ""}`
      : asset.current_holder || null,
    print_count: printed.get(asset.id)?.print_count ?? 0,
    has_existing_label: printed.get(asset.id)?.has_existing_label ?? false,
    last_printed_at: printed.get(asset.id)?.last_printed_at ?? null,
  }));

  // มาจากหน้าเตรียมพนักงานใหม่: แสดงเฉพาะเครื่องที่เพิ่งมอบ
  const params = await searchParams;
  const requested = typeof params?.assetIds === "string" ? new Set(params.assetIds.split(",")) : new Set();
  const onlyIds = rows.filter((asset) => requested.has(asset.id)).slice(0, 100).map((asset) => asset.id);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <header className="rounded-2xl bg-gradient-to-br from-slate-900 to-blue-900 p-5 text-white shadow-lg sm:p-7">
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-blue-200">Asset labels</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">ติดสติ๊กเกอร์</h1>
          <p className="mt-2 text-blue-100">พิมพ์รหัสตามรายการด้วยเครื่องพิมพ์ label ติดที่ตัวเครื่อง แล้วกด “ติดแล้ว”</p>
        </header>
        <LabelChecklist initialAssets={rows} onlyIds={onlyIds} />
      </div>
    </main>
  );
}
