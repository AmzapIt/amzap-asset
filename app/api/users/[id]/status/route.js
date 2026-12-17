import { query } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";

export const runtime = "nodejs";

// =========================================================
// PATCH /api/users/[id]/status
//
// ใช้เปลี่ยนสถานะพนักงาน
//
// เฉพาะ Admin
// =========================================================
export async function PATCH(request, { params }) {
  // ตรวจสิทธิ์ก่อน
  const denied = await requirePermission(request, "employee.edit");

  if (denied) {
    return denied;
  }

  try {
    const { id } = await params;

    // =====================================================
    // ตรวจ User ID
    // =====================================================
    if (!/^[1-9]\d*$/.test(String(id))) {
      return Response.json(
        {
          success: false,
          error: "User ID ไม่ถูกต้อง",
        },
        {
          status: 400,
        },
      );
    }

    // =====================================================
    // อ่านค่าที่ Frontend ส่งมา
    //
    // รองรับ { is_active: true } หรือ { is_active: false }
    // =====================================================
    const body = await request.json();

    const isActive = body.is_active;

    // =====================================================
    // is_active ต้องเป็น boolean เท่านั้น
    // =====================================================
    if (typeof isActive !== "boolean") {
      return Response.json(
        {
          success: false,
          error: "is_active ต้องเป็น boolean",
        },
        {
          status: 400,
        },
      );
    }

    if (isActive) {
      const openOffboarding = await query(
        "SELECT 1 FROM public.employee_offboardings WHERE user_id=$1 AND closed_at IS NULL",
        [id],
      );
      if (openOffboarding.rowCount) {
        return Response.json(
          { error: "กรุณาปิดเคสตรวจคืนก่อนเปิดใช้งานพนักงานอีกครั้ง" },
          { status: 409 },
        );
      }
    }

    // =====================================================
    // Update PostgreSQL
    // =====================================================
    const result = await query(
      `
        UPDATE public."user"
        SET is_active = $1
        WHERE id = $2
        RETURNING
          id,
          employee_code,
          full_name,
          nickname,
          email,
          department_id,
          location_id,
          position,
          is_active,
          created_at
      `,
      [
        isActive,
        id,
      ],
    );

    // =====================================================
    // ไม่พบ User
    // =====================================================
    if (!result.rowCount) {
      return Response.json(
        {
          success: false,
          error: "ไม่พบพนักงาน",
        },
        {
          status: 404,
        },
      );
    }

    // =====================================================
    // สำเร็จ
    // =====================================================
    await logAction({ category: "employee", action: isActive ? "เปิดใช้งานพนักงาน" : "ปิดใช้งานพนักงาน", employeeId: id });
    return Response.json({
      success: true,
      user: result.rows[0],
    });
  } catch (error) {
    console.error(
      "PATCH /api/users/[id]/status error:",
      error,
    );

    return Response.json(
      {
        success: false,
        error: "ไม่สามารถเปลี่ยนสถานะพนักงานได้",
      },
      {
        status: 500,
      },
    );
  }
}
