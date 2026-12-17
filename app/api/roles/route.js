import { requirePermission } from "@/lib/access";
import { getDbPool, query } from "@/lib/db";
import { logAction } from "@/lib/log-action";
import { RoleError, createRole, listRoles } from "@/lib/roles";

export const runtime = "nodejs";

function failure(error, fallback) {
  if (error instanceof RoleError) return Response.json({ success: false, error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return Response.json({ success: false, error: "ข้อมูลคำขอไม่ถูกต้อง" }, { status: 400 });
  console.error(fallback, error);
  return Response.json({ success: false, error: "ไม่สามารถดำเนินการได้ กรุณาลองใหม่" }, { status: 500 });
}

// GET /api/roles: role ทั้งหมดพร้อมสิทธิ์และจำนวนบัญชีที่ใช้
export async function GET(request) {
  const denied = await requirePermission(request, "account.manage");
  if (denied) return denied;
  try {
    return Response.json({ success: true, roles: await listRoles({ query }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, "List roles failed");
  }
}

// POST /api/roles: { name, description?, permissions[] }
export async function POST(request) {
  const denied = await requirePermission(request, "account.manage");
  if (denied) return denied;
  try {
    const role = await createRole(getDbPool(), await request.json());
    await logAction({ category: "account", action: "สร้าง Role", ref: role.name, href: "/settings?tab=roles",
      detail: `${role.permissions.length} สิทธิ์` });
    return Response.json({ success: true, role }, { status: 201 });
  } catch (error) {
    return failure(error, "Create role failed");
  }
}
