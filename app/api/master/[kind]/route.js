import { query } from "@/lib/db";
import { masterConfig } from "@/lib/master-config";
import { withMasterUsage } from "@/lib/master-usage";
import { saveMaster } from "@/lib/master-data";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";
export const runtime = "nodejs";
export async function GET(request, { params }) {
  const { kind } = await params;
  if (!Object.hasOwn(masterConfig, kind))
    return Response.json({ error: "Not found" }, { status: 404 });
  try {
    return Response.json({
      rows: await withMasterUsage(kind, (await query(kind === "locations"
        // ห้องเรียงต่อจากสาขาของตัวเอง และมีชื่อเต็ม "สาขา › ห้อง"
        ? "SELECT *, public.location_label(id) AS label FROM public.locations ORDER BY public.location_label(id), id"
        : kind === "asset_types"
          // ชื่อหมวดและแบบฟอร์มของหมวด ใช้ทั้งตาราง Master และหน้าลงทะเบียน Asset
          ? `SELECT t.*, c.name AS category_name, c.form_type, c.is_active AS category_is_active
             FROM public.asset_types t JOIN public.asset_categories c ON c.id=t.category_id
             ORDER BY t.name,t.id`
          : kind === "asset_categories"
            ? `SELECT c.*, public.location_label(c.default_stock_location_id) AS default_stock_name
               FROM public.asset_categories c ORDER BY c.id`
            : `SELECT * FROM public.${kind} ORDER BY name,id`)).rows, { query }),
    });
  } catch (error) {
    console.error(error);
    return Response.json(
      { error: "Unable to load master data" },
      { status: 500 },
    );
  }
}
export async function POST(request, { params }) {
  // Admin / IT Staff สามารถเพิ่มหรือแก้ Master Data
  const denied = await requirePermission(request, "master.manage");
  if (denied) return denied;
  const { kind } = await params;
  if (!Object.hasOwn(masterConfig, kind))
    return Response.json({ error: "Not found" }, { status: 404 });
  try {
    const body = await request.json();
    const result = await saveMaster(kind, body);
    if (result.rowCount) {
      await logAction({ category: "master", action: body?.id ? "แก้ไข Master Data" : "เพิ่ม Master Data",
        ref: [result.rows[0].code, result.rows[0].name].filter(Boolean).join(" "), href: `/master/${kind}`, detail: kind });
    }
    return result.rowCount
      ? Response.json({ row: result.rows[0] })
      : Response.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    // ข้อความจาก trigger ของ DB (เช่น กติกาห้อง/สาขา) เป็นภาษาไทยที่ให้ผู้ใช้อ่านได้
    if (error.code === "P0001") return Response.json({ error: error.message }, { status: 400 });
    if (error.code) {
      console.error(error);
      return Response.json(
        {
          error:
            error.code === "23505"
              ? "Name or code already exists"
              : "Unable to save master data",
        },
        { status: error.code === "23505" ? 409 : 400 },
      );
    }
    return Response.json({ error: error.message }, { status: 400 });
  }
}
