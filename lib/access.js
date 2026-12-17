import { auth } from "@/auth";
import { query } from "@/lib/db";
import { isPermission, loadAccountPermissions } from "@/lib/permissions";

/**
 * =========================================================
 * requirePermission(request, key)
 * =========================================================
 *
 * ใช้ป้องกัน API ตามสิทธิ์ (ดูรายการใน lib/permissions.js)
 *
 *   const denied = await requirePermission(request, "asset.edit");
 *   if (denied) return denied;
 *
 * ตรวจบัญชีจาก Database ใหม่ทุกครั้ง ไม่เชื่อ Role จาก JWT อย่างเดียว
 * - ปิดบัญชี → ใช้งานไม่ได้ทันที
 * - เปลี่ยน Role หรือสิทธิ์ของ Role → มีผลทันที
 *
 * คืนค่า null = อนุญาต, Response = ปฏิเสธ
 * =========================================================
 */
export async function requirePermission(request, key) {
  if (!isPermission(key)) throw new Error(`Unknown permission: ${key}`);
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return Response.json({ error: "Authentication required" }, { status: 401 });
    }

    const account = await loadAccountPermissions({ query }, session.user.id);
    if (!account) {
      return Response.json({ error: "Account not found" }, { status: 401 });
    }
    if (!account.is_active) {
      return Response.json({ error: "Account is inactive" }, { status: 403 });
    }
    if (account.must_change_password) {
      return Response.json({ error: "Password change required" }, { status: 403 });
    }
    if (!account.can(key)) {
      return Response.json({ error: "บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้" }, { status: 403 });
    }
    return null;
  } catch (error) {
    console.error("Authorization check failed:", error);
    return Response.json({ error: "Unable to verify permissions" }, { status: 500 });
  }
}
