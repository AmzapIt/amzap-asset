import { workflowPageAccount } from "@/lib/asset-workflow-api";
import EditAssetForm from "./EditAssetForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// แก้ไข Asset: ตรวจสิทธิ์ฝั่ง Server ก่อนแสดงฟอร์ม (ฟอร์มเป็น Client Component)
export default async function Page() {
  await workflowPageAccount("asset.edit");
  return <EditAssetForm />;
}
