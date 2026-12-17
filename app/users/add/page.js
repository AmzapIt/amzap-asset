import { workflowPageAccount } from "@/lib/asset-workflow-api";
import AddUserForm from "./AddUserForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// เพิ่มพนักงาน: ตรวจสิทธิ์ฝั่ง Server ก่อนแสดงฟอร์ม (ฟอร์มเป็น Client Component)
export default async function Page() {
  await workflowPageAccount("employee.create");
  return <AddUserForm />;
}
