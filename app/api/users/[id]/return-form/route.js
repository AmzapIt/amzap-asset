import { requirePermission } from "@/lib/access";
import { getCurrentAccessories, getRecipient, getReportAssets } from "@/lib/asset-report";
import { returnFormPdf } from "@/lib/export-files";
import { returnFormFilename } from "@/lib/export-filename";
import { getItSignerName } from "@/lib/document-settings";
import { auth } from "@/auth";
import { getDbPool } from "@/lib/db";
import { issueNumberedDocument } from "@/lib/document-numbers";
import { logActivity } from "@/lib/activity-log";
import { formatUserDisplayName } from "@/lib/user-display";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const validId = (v) => typeof v === "string" && /^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;

// GET /api/users/:id/return-form
// ใบคืนทรัพย์สินแบบกรอกมือ จากของที่พนักงานถืออยู่ตอนนี้ (อ่านอย่างเดียว)
// พิมพ์ได้ทั้งพนักงาน Active และ Inactive เพื่อตามของที่ยังค้างหลังลาออกหรือปิดสถานะ
export async function GET(request, { params }) {
  const denied = await requirePermission(request, "offboarding.process");
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!validId(id)) return Response.json({ error: "Invalid ID" }, { status: 400 });
    const employee = await getRecipient(id);
    if (!employee) return Response.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
    const [assets, accessories, itSignerName] = await Promise.all([getReportAssets(), getCurrentAccessories(id), getItSignerName()]);
    const held = assets.filter((asset) => asset.current_holder_id === id);
    const accountId = (await auth())?.user?.id ?? null;
    // ออกเลข RT + log ใน transaction เดียว · เปิดซ้ำภายใน 10 นาทีได้เลขเดิม
    const { documentNo, result: buffer, reused } = await issueNumberedDocument(getDbPool(), "RT", {
      userId: id, userName: formatUserDisplayName(employee), assets: held, accountId,
      details: { accessories: accessories.map((item) => String(item.id)).sort() },
    }, (number) => returnFormPdf(employee, held, accessories, itSignerName, number));
    const filename = returnFormFilename(employee, documentNo);
    // PDF viewer อาจโหลดซ้ำหลายครั้ง: บันทึกพิมพ์ซ้ำเฉพาะเมื่อไม่ได้ออกเลขใหม่ในคำขอนี้
    await logActivity({ category: "document", action: reused ? "พิมพ์ซ้ำใบคืนทรัพย์สิน" : "ออกใบคืนทรัพย์สิน", ref: documentNo, dedupe: reused,
      employeeId: id, detail: `Asset ${held.length} รายการ · Accessories ${accessories.length} รายการ`, accountId });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="AMZAP-${documentNo}.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Return form failed", error);
    return Response.json({ error: "ไม่สามารถสร้างใบคืนทรัพย์สินได้" }, { status: 500 });
  }
}
