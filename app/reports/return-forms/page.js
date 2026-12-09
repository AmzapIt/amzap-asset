import { redirect } from "next/navigation";
import { query } from "@/lib/db";
import { getCurrentAccessories, getReportAssets } from "@/lib/asset-report";
import { workflowPageAccount } from "@/lib/asset-workflow-api";
import ReportTable from "../ReportTable";
import ReportsShell, { ReportLoadError } from "../ReportsShell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_LABELS = {
  active: "Active",
  offboarding: "ลาออก · กำลังคืนของ",
  inactive: "Inactive อื่น ๆ",
};
const statusOptions = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));

const columns = [
  { key: "employee_name", label: "พนักงาน" },
  { key: "status_label", label: "สถานะ" },
  { key: "employee_code", label: "รหัสพนักงาน" },
  { key: "department_name", label: "แผนก" },
  { key: "asset_count", label: "Asset ที่ถือ" },
  { key: "accessory_count", label: "Accessory ที่ถือ (ชิ้น)" },
];

// พิมพ์ใบคืนแบบกรอกมือ: แสดงพนักงานที่ยังถือของอยู่ทุกสถานะ (ค่าเริ่มต้นกรองเฉพาะ Active)
// ลาออก · กำลังคืนของ = มีเคสลาออกที่ยังเปิดอยู่ · Inactive อื่น ๆ = ปิดสถานะโดยไม่มีเคสเปิด
export default async function ReturnFormsPage() {
  const account = await workflowPageAccount();
  if (!account.canWrite) redirect("/");
  let assets;
  let accessories;
  let users;
  try {
    [assets, accessories, users] = await Promise.all([
      getReportAssets(),
      getCurrentAccessories(),
      query(`
        SELECT u.id::text AS id,u.employee_code,u.full_name,u.nickname,u.is_active,d.name AS department_name,
               EXISTS (SELECT 1 FROM public.employee_offboardings o
                       WHERE o.user_id=u.id AND o.closed_at IS NULL) AS offboarding_open
        FROM public."user" u LEFT JOIN public.departments d ON d.id=u.department_id
        ORDER BY u.full_name
      `),
    ]);
  } catch (error) {
    console.error("Return form list load failed", error);
    return <ReportLoadError retryHref="/reports/return-forms" />;
  }

  const assetCount = new Map();
  for (const asset of assets) {
    if (asset.current_holder_id) assetCount.set(asset.current_holder_id, (assetCount.get(asset.current_holder_id) || 0) + 1);
  }
  const accessoryCount = new Map();
  for (const item of accessories) {
    accessoryCount.set(item.user_id, (accessoryCount.get(item.user_id) || 0) + Number(item.quantity));
  }
  const rows = users.rows
    .map((user) => {
      const status = user.is_active ? "active" : user.offboarding_open ? "offboarding" : "inactive";
      return {
        ...user,
        user_id: user.id,
        status,
        status_label: STATUS_LABELS[status],
        employee_name: user.nickname?.trim() ? `${user.full_name} (${user.nickname.trim()})` : user.full_name,
        asset_count: assetCount.get(user.id) || 0,
        accessory_count: accessoryCount.get(user.id) || 0,
      };
    })
    .filter((row) => row.asset_count > 0 || row.accessory_count > 0);

  return (
    <ReportsShell view="return-forms" canViewOperational title="ใบคืนทรัพย์สิน"
      description="พิมพ์ใบคืนในวันสุดท้ายของพนักงาน หรือตามของที่ยังค้างหลังลาออก ตรวจนับของจริงแล้วกรอกผลและลงนามด้วยมือ จากนั้นคีย์รับคืนในระบบตามใบ">
      <ReportTable rows={rows} columns={columns} filename="AMZAP-พนักงานที่ถือทรัพย์สิน.csv"
        filterField="status" filterLabel="สถานะพนักงาน" filterOptions={statusOptions} initialFilter="active"
        linkField="employee_name" linkLabel="เปิดหน้าพนักงาน" linkTargetField="user_id"
        linkPrefix="/users/" extraLinkLabel="พิมพ์ใบคืน" extraLinkPrefix="/api/users/"
        extraLinkSuffix="/return-form" />
    </ReportsShell>
  );
}
