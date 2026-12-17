import { query } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";

export const runtime = "nodejs";

// =========================================================
// GET /api/users
//
// ใช้ดึงรายชื่อพนักงานทั้งหมด
// =========================================================
export async function GET(request) {
  const denied = await requirePermission(request, "employee.view");
  if (denied) return denied;

  try {
    const result = await query(`
      SELECT
        u.id,
        u.employee_code,
        u.full_name,
        u.full_name_en,
        u.nickname,
        u.nickname_en,
        u.email,
        u.department_id,
        d.name AS department_name,
        u.location_id,
        l.name AS location_name,
        u.position,
        u.is_active,
        u.created_at
      FROM public."user" u
      LEFT JOIN public.departments d
        ON d.id = u.department_id
      LEFT JOIN public.locations l
        ON l.id = u.location_id
      ORDER BY u.id
    `);

    return Response.json({
      success: true,
      users: result.rows,
    });
  } catch (error) {
    console.error("GET users error:", error);

    return Response.json(
      {
        success: false,
        error: "ไม่สามารถโหลดข้อมูลพนักงานได้",
      },
      {
        status: 500,
      }
    );
  }
}

// =========================================================
// POST /api/users
//
// เพิ่มพนักงานใหม่
// เฉพาะ Admin
// =========================================================
export async function POST(request) {
  const denied = await requirePermission(request, "employee.create");

  if (denied) {
    return denied;
  }

  try {
    const body = await request.json();

    // =====================================================
    // Normalize ค่า
    // =====================================================
    const employeeCode =
      typeof body.employee_code === "string"
        ? body.employee_code.trim()
        : "";

    const fullName =
      typeof body.full_name === "string"
        ? body.full_name.trim()
        : "";

    const fullNameEn =
      typeof body.full_name_en === "string"
        ? body.full_name_en.trim()
        : "";

    const nickname =
      typeof body.nickname === "string" ? body.nickname.trim() : "";

    const nicknameEn =
      typeof body.nickname_en === "string" ? body.nickname_en.trim() : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim()
        : "";

    const position =
      typeof body.position === "string"
        ? body.position.trim()
        : "";

    const departmentId =
      body.department_id === "" ||
      body.department_id == null
        ? null
        : String(body.department_id);

    const locationId =
      body.location_id === "" || body.location_id == null
        ? null
        : String(body.location_id);

    const validActivityValues = [true, false, "true", "false"];
    const isActive = body.is_active === true || body.is_active === "true";

    // =====================================================
    // Validation
    // =====================================================
    if (!fullName) {
      return Response.json(
        {
          error: "กรุณากรอกชื่อพนักงาน",
        },
        {
          status: 400,
        }
      );
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return Response.json(
        {
          error: "รูปแบบ Email ไม่ถูกต้อง",
        },
        {
          status: 400,
        }
      );
    }

    if (!validActivityValues.includes(body.is_active)) {
      return Response.json(
        {
          error: "สถานะพนักงานไม่ถูกต้อง",
        },
        {
          status: 400,
        }
      );
    }

    // =====================================================
    // ตรวจ Department
    //
    // Employee ใหม่เลือกได้เฉพาะ Department Active
    // =====================================================
    if (departmentId) {
      if (!/^[1-9]\d*$/.test(departmentId)) {
        return Response.json(
          {
            error: "Department ไม่ถูกต้อง",
          },
          {
            status: 400,
          }
        );
      }

      const departmentResult = await query(
        `
          SELECT id
          FROM public.departments
          WHERE id = $1
            AND is_active = true
          LIMIT 1
        `,
        [departmentId]
      );

      if (!departmentResult.rowCount) {
        return Response.json(
          {
            error:
              "ไม่พบ Department หรือ Department ถูกปิดใช้งาน",
          },
          {
            status: 400,
          }
        );
      }
    }

    if (fullNameEn.length > 200) {
      return Response.json(
        { error: "Full Name (English) ต้องไม่เกิน 200 ตัวอักษร" },
        { status: 400 },
      );
    }

    if (nickname.length > 100 || nicknameEn.length > 100) {
      return Response.json(
        { error: "Nickname ต้องไม่เกิน 100 ตัวอักษร" },
        { status: 400 },
      );
    }

    if (locationId) {
      if (!/^[1-9]\d*$/.test(locationId)) {
        return Response.json(
          { error: "Location ไม่ถูกต้อง" },
          { status: 400 },
        );
      }

      const locationResult = await query(
        `
          SELECT id
          FROM public.locations
          WHERE id = $1
            AND is_active = true
          LIMIT 1
        `,
        [locationId],
      );

      if (!locationResult.rowCount) {
        return Response.json(
          { error: "ไม่พบ Location หรือ Location ถูกปิดใช้งาน" },
          { status: 400 },
        );
      }
    }

    const result = await query(
      `
        INSERT INTO public."user" (
          employee_code,
          full_name,
          email,
          department_id,
          location_id,
          position,
          is_active,
          nickname,
          full_name_en,
          nickname_en
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10
        )
        RETURNING
          id,
          employee_code,
          full_name,
          full_name_en,
          nickname,
          nickname_en,
          email,
          department_id,
          location_id,
          position,
          is_active,
          created_at
      `,
      [
        employeeCode || null,
        fullName,
        email || null,
        departmentId,
        locationId,
        position || null,
        isActive,
        nickname || null,
        fullNameEn || null,
        nicknameEn || null,
      ]
    );

    await logAction({ category: "employee", action: "เพิ่มพนักงาน", employeeId: result.rows[0]?.id, detail: result.rows[0]?.employee_code });
    return Response.json(
      {
        success: true,
        user: result.rows[0],
      },
      {
        status: 201,
      }
    );
  } catch (error) {
    console.error("POST user error:", error);

    // employee_code UNIQUE
    if (error.code === "23505") {
      return Response.json(
        {
          error:
            "Employee Code นี้มีอยู่ในระบบแล้ว",
        },
        {
          status: 409,
        }
      );
    }

    return Response.json(
      {
        success: false,
        error: "ไม่สามารถเพิ่มพนักงานได้",
      },
      {
        status: 500,
      }
    );
  }
}
