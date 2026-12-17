import ExcelJS from "exceljs";
import { auth } from "@/auth";
import { requirePermission } from "@/lib/access";
import { clearActivityLog, LOG_CATEGORIES, listActivityForExport, parseLogFilters } from "@/lib/activity-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});

// GET /api/activity-log?cat=&from=&to=&q= → ดาวน์โหลด Log เป็น Excel ตามตัวกรอง (Admin เท่านั้น)
export async function GET(request) {
  const denied = await requirePermission(request, "log.view");
  if (denied) return denied;
  try {
    const filters = parseLogFilters(Object.fromEntries(new URL(request.url).searchParams));
    const rows = await listActivityForExport(filters);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "AMZAP IT Asset Management";
    const sheet = workbook.addWorksheet("Log", { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.columns = [
      { key: "time", header: "เวลา", width: 20 },
      { key: "category", header: "หมวด", width: 14 },
      { key: "action", header: "รายการ", width: 36 },
      { key: "ref", header: "เลขที่/อ้างอิง", width: 24 },
      { key: "employee", header: "พนักงาน", width: 28 },
      { key: "detail", header: "รายละเอียด", width: 60 },
      { key: "actor", header: "โดย", width: 22 },
    ];
    sheet.getRow(1).font = { bold: true };
    for (const row of rows) {
      sheet.addRow({
        time: timeFormat.format(new Date(row.occurred_at)).replace(",", ""),
        category: LOG_CATEGORIES[row.category] ?? row.category,
        action: row.action, ref: row.ref ?? "", employee: row.employee_name ?? "",
        detail: row.detail ?? "", actor: row.actor_name ?? "",
      });
    }
    const buffer = await workbook.xlsx.writeBuffer();
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(new Uint8Array(buffer), { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="AMZAP-Log-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    console.error("Activity log export failed", error);
    return Response.json({ error: "ไม่สามารถ Export Log ได้" }, { status: 500 });
  }
}

// DELETE /api/activity-log { before?: "YYYY-MM-DD" } → เคลียร์ Log (Admin เท่านั้น)
// ลบเฉพาะตาราง activity_events ไม่กระทบข้อมูลจริง
export async function DELETE(request) {
  const denied = await requirePermission(request, "log.view");
  if (denied) return denied;
  try {
    const raw = await request.text();
    if (raw.length > 200) return Response.json({ error: "ข้อมูลยาวเกินไป" }, { status: 400 });
    const body = raw ? JSON.parse(raw) : {};
    const before = typeof body?.before === "string" ? body.before : "";
    const removed = await clearActivityLog({ before }, (await auth())?.user?.id ?? null);
    return Response.json({ success: true, removed });
  } catch (error) {
    if (error instanceof SyntaxError || error.message === "Invalid date") {
      return Response.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });
    }
    console.error("Activity log clear failed", error);
    return Response.json({ error: "เคลียร์ Log ไม่สำเร็จ" }, { status: 500 });
  }
}
