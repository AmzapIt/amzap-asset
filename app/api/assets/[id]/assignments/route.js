import {
  changeAssignment,
  AssignmentError,
} from "@/lib/assignments";

import { requirePermission } from "@/lib/access";
import { query } from "@/lib/db";
import { logAction } from "@/lib/log-action";
import { auth } from "@/auth";

export const runtime = "nodejs";

// =========================================================
// POST /api/assets/[id]/assignments
//
// รองรับ:
// - assign
// - return
// - change assignee
//
// สิทธิ์: assign → asset.issue · return / ready → asset.return
// =========================================================
export async function POST(request, { params }) {
  // =====================================================
  // 2. Asset ID
  // =====================================================
  const { id } = await params;

  // =====================================================
  // 3. อ่าน JSON
  // =====================================================
  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      {
        error: "Invalid JSON",
      },
      {
        status: 400,
      }
    );
  }

  // Permission ตามประเภทงาน (action ที่ไม่รู้จักใช้สิทธิ์จ่ายของ แล้วให้ lib ปฏิเสธเอง)
  const denied = await requirePermission(
    request,
    ["return", "ready"].includes(body?.action) ? "asset.return" : "asset.issue",
  );
  if (denied) {
    return denied;
  }

  // =====================================================
  // 4. ทำ Assignment
  //
  // Validation + Transaction หลักอยู่ใน:
  // lib/assignments.js
  // =====================================================
  try {
    const session = await auth();
    const assignment = await changeAssignment(id, body, String(session.user.id));
    const shared = body.action === "assign" ? body.target === "shared" : assignment?.shared === true;
    const ASSIGN_ACTIONS = shared
      ? { assign: "ติดตั้งเป็น Asset ส่วนกลาง", return: "ถอด Asset ส่วนกลางเข้าคลัง" }
      : { assign: "มอบ Asset ให้พนักงาน", return: "รับคืน Asset เข้าคลัง", ready: "ซ่อมเสร็จ พร้อมใช้งาน" };
    const place = body.action === "assign"
      ? (await query("SELECT public.location_label($1::bigint) AS label", [body.locationId]).catch(() => null))?.rows?.[0]?.label
      : null;
    await logAction({ category: "asset", action: ASSIGN_ACTIONS[body.action] ?? "เปลี่ยนผู้ถือ Asset", assetId: id,
      employeeId: shared ? null : body.action === "assign" ? body.assignedTo : assignment?.returned_by_user_id ?? body.returnedByUserId,
      detail: [body.date, shared && place ? `ส่วนกลาง · ${place}` : null, assignment?.stock_name ? `เข้า${assignment.stock_name}` : null, body.returnReason || body.readyReason || body.assignmentNotes,
        body.action === "return" ? (body.returnCondition === "repair" ? "ส่งซ่อม" : "พร้อมใช้") : null].filter(Boolean).join(" · "),
      accountId: String(session.user.id) });

    return Response.json({
      success: true,
      assignment,
    });
  } catch (error) {
    // Error ที่ lib/assignments.js ตั้งใจให้แสดงกับผู้ใช้
    if (error instanceof AssignmentError) {
      return Response.json(
        {
          error: error.message,
        },
        {
          status: error.status || 400,
        }
      );
    }

    // Error จริงของ Database ไม่ส่งรายละเอียดกลับ Browser
    console.error("Assignment error:", error);

    return Response.json(
      {
        error: "Unable to update assignment",
      },
      {
        status: 500,
      }
    );
  }
}
