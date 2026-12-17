import { workflowPageAccount } from "@/lib/asset-workflow-api";
import ReceiveForm from "./ReceiveForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// รับของเข้า: ตรวจสิทธิ์ฝั่ง Server ก่อนแสดงฟอร์ม (ฟอร์มเป็น Client Component)
export default async function Page() {
  const account = await workflowPageAccount("asset.receive");
  return <ReceiveForm canPrintLabels={account.can("label.print")} canIssue={account.can("asset.issue")} />;
}
