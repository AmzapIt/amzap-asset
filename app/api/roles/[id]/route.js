import { requirePermission } from "@/lib/access";
import { getDbPool } from "@/lib/db";
import { logAction } from "@/lib/log-action";
import { RoleError, deleteRole, permissionDiff, updateRole } from "@/lib/roles";

export const runtime = "nodejs";

function failure(error, fallback) {
  if (error instanceof RoleError) return Response.json({ success: false, error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return Response.json({ success: false, error: "ข้อมูลคำขอไม่ถูกต้อง" }, { status: 400 });
  console.error(fallback, error);
  return Response.json({ success: false, error: "ไม่สามารถดำเนินการได้ กรุณาลองใหม่" }, { status: 500 });
}

// PATCH /api/roles/[id]: { name?, description?, permissions? }
export async function PATCH(request, { params }) {
  const denied = await requirePermission(request, "account.manage");
  if (denied) return denied;
  try {
    const { id } = await params;
    const { before, after } = await updateRole(getDbPool(), id, await request.json());
    const changes = [
      before.name !== after.name && `ชื่อ ${before.name} → ${after.name}`,
      before.description !== after.description && "คำอธิบาย",
      permissionDiff(before.permissions, after.permissions),
    ].filter(Boolean).join(" · ");
    await logAction({ category: "account", action: "แก้ไข Role", ref: after.name, href: "/settings?tab=roles",
      detail: changes || "ไม่มีการเปลี่ยนแปลง" });
    return Response.json({ success: true, role: after });
  } catch (error) {
    return failure(error, "Update role failed");
  }
}

// DELETE /api/roles/[id]: ลบได้เฉพาะ role ที่สร้างเพิ่มและไม่มีบัญชีใช้อยู่
export async function DELETE(request, { params }) {
  const denied = await requirePermission(request, "account.manage");
  if (denied) return denied;
  try {
    const { id } = await params;
    const role = await deleteRole(getDbPool(), id);
    await logAction({ category: "account", action: "ลบ Role", ref: role.name, href: "/settings?tab=roles" });
    return Response.json({ success: true });
  } catch (error) {
    return failure(error, "Delete role failed");
  }
}
