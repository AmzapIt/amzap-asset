import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";
import { auth } from "@/auth";
import { AssignmentError, returnAssets } from "@/lib/assignments";

export const runtime = "nodejs";

// POST /api/assets/return — รับคืนหลายชิ้นในครั้งเดียว (หน้า /return) สูงสุด 50 ชิ้น
export async function POST(request) {
  const denied = await requirePermission(request, "asset.return");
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
    const result = await returnAssets(body, accountId);
    // log แยกรายชิ้น ให้ประวัติของแต่ละ Asset เห็นเหมือนรับคืนจากหน้ารายละเอียด
    for (const item of result.items) {
      await logAction({
        category: "asset",
        action: item.shared ? "ถอด Asset ส่วนกลางเข้าคลัง" : "รับคืน Asset เข้าคลัง",
        assetId: item.asset_id,
        employeeId: item.shared ? null : item.returned_by_user_id,
        detail: [body.date, "รับคืน", `เข้า${item.stock_name}`, body.reason, item.condition === "repair" ? "ส่งซ่อม" : "พร้อมใช้"].filter(Boolean).join(" · "),
        accountId,
      });
    }
    return Response.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof AssignmentError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Return assets error:", error);
    return Response.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  }
}
