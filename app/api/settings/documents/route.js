import { auth } from "@/auth";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";
import { DocumentSettingsError, saveItSignerName } from "@/lib/document-settings";

export const runtime = "nodejs";

// PUT /api/settings/documents { itSignerName } — Admin เท่านั้น
export async function PUT(request) {
  const denied = await requirePermission(request, "settings.manage");
  if (denied) return denied;
  try {
    const raw = await request.text();
    if (raw.length > 1000) throw new DocumentSettingsError("ข้อมูลยาวเกินไป");
    const body = JSON.parse(raw);
    const session = await auth();
    const itSignerName = await saveItSignerName(body?.itSignerName, String(session.user.id));
    await logAction({ category: "settings", action: "เปลี่ยนชื่อผู้เซ็นฝั่ง IT", detail: itSignerName, accountId: String(session.user.id) });
    return Response.json({ success: true, itSignerName });
  } catch (error) {
    if (error instanceof DocumentSettingsError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return Response.json({ error: "ข้อมูลคำขอไม่ถูกต้อง" }, { status: 400 });
    console.error("Save document settings failed", error);
    return Response.json({ error: "บันทึกการตั้งค่าไม่สำเร็จ" }, { status: 500 });
  }
}
