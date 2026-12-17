import { requirePermission } from "@/lib/access";
import { query } from "@/lib/db";
import { logAction } from "@/lib/log-action";
import { auth } from "@/auth";
import { AssignmentError, issueAssets } from "@/lib/assignments";

export const runtime = "nodejs";

// POST /api/assets/issue — จ่ายของหลายชิ้นในครั้งเดียว (หน้า /issue)
// ให้พนักงาน: สูงสุด 7 ชิ้น (ใบรับมอบ 1 ใบ) · ส่วนกลาง: สูงสุด 50 ชิ้น
export async function POST(request) {
  const denied = await requirePermission(request, "asset.issue");
  if (denied) return denied;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  try {
    const session = await auth();
    const accountId = String(session.user.id);
    const result = await issueAssets(body, accountId);
    const shared = result.target === "shared";
    const place = (await query("SELECT public.location_label($1::bigint) AS label", [body.locationId]).catch(() => null))?.rows?.[0]?.label ?? "";
    // log แยกรายชิ้น ให้ประวัติของแต่ละ Asset เห็นการจ่ายเหมือนการมอบจากหน้ารายละเอียด
    for (const row of result.assignments) {
      await logAction({
        category: "asset",
        action: shared ? "ติดตั้งเป็น Asset ส่วนกลาง" : "มอบ Asset ให้พนักงาน",
        assetId: row.asset_id,
        employeeId: shared ? null : body.assignedTo,
        detail: [body.date, "จ่ายของ", shared ? `ส่วนกลาง · ${place}` : place, body.assignmentNotes].filter(Boolean).join(" · "),
        accountId,
      });
    }
    return Response.json({ success: true, ...result, placeLabel: place }, { status: 201 });
  } catch (error) {
    if (error instanceof AssignmentError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Issue assets error:", error);
    return Response.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  }
}
