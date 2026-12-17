import { accessoryApi } from "@/lib/accessory-api";
import { issueRequisitionAccessory } from "@/lib/accessory-inventory";
import { requisitionRef } from "@/lib/asset-requisitions";

export const runtime = "nodejs";

// POST /api/asset-requisitions/[id]/issue — จ่าย Accessory 1 รายการตามใบขอเบิก (Admin / IT Staff)
export async function POST(request, { params }) {
  const { id } = await params;
  return accessoryApi(request, "requisition.manage", async (actor) => ({
    result: await issueRequisitionAccessory(id, await request.json(), actor),
  }), async ({ result }) => ({
    category: "accessory", action: "จ่าย Accessory ตามใบขอเบิก", ...await requisitionRef(id),
    accessoryStockId: result.stock_item_id,
    detail: [`${result.item_name} ${result.quantity} ชิ้น`,
      result.returned_action === "return" ? "ของเดิมคืนเข้าคลัง" : result.returned_action === "dispose" ? "ของเดิมตัดออก (ชำรุด)" : ""]
      .filter(Boolean).join(" · "),
  }));
}
