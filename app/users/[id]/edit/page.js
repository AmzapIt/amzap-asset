import { workflowPageAccount } from "@/lib/asset-workflow-api";
import EditUserForm from "./EditUserForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// แก้ไขพนักงาน: ตรวจสิทธิ์ฝั่ง Server ก่อนแสดงฟอร์ม (ฟอร์มเป็น Client Component)
export default async function Page() {
  await workflowPageAccount("employee.edit");
  return <EditUserForm />;
}
