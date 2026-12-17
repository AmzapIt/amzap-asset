import { getDbPool } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";
import { auth } from "@/auth";
import { AssetWorkflowError } from "@/lib/asset-scan";
import { parseReceiveInput, receiveAssets } from "@/lib/asset-intake";

export const runtime = "nodejs";

// POST /api/assets/receive — รับของเข้า 1 ถึง 100 ชิ้นในครั้งเดียว (หน้า /receive)
export async function POST(request) {
  const denied = await requirePermission(request, "asset.receive");
  if (denied) return denied;

  let input;
  try {
    input = parseReceiveInput(await request.json());
  } catch (error) {
    if (error instanceof AssetWorkflowError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  const session = await auth();
  const accountId = String(session.user.id);
  const client = await getDbPool().connect();
  try {
    await client.query("BEGIN");
    const result = await receiveAssets(client, input, accountId);
    await client.query("COMMIT");

    const codes = result.assets.map((asset) => asset.asset_code);
    const range = codes.length > 1 ? `${codes[0]} – ${codes.at(-1)}` : codes[0];
    await logAction({
      category: "asset",
      action: result.placement === "in_use" ? "รับเข้าพร้อมใช้งาน" : "รับของเข้าคลัง",
      assetId: codes.length === 1 ? result.assets[0].id : undefined,
      ref: codes.length > 1 ? range : undefined,
      detail: `${input.assetName} · ${codes.length} ชิ้น · ${result.placement === "in_use" ? "ใช้งานที่ " : ""}${result.placeLabel}`,
      accountId,
    });
    return Response.json({ success: true, ...result, range }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error instanceof AssetWorkflowError) return Response.json({ error: error.message }, { status: error.status });
    if (error.code === "23505") {
      return Response.json({ error: "รหัสบางตัวถูกใช้ไปพร้อมกันพอดี กรุณาตรวจเลขเริ่มต้นแล้วลองใหม่" }, { status: 409 });
    }
    if (error.code === "P0001" && error.message === "Asset code sequence exceeded 999") {
      return Response.json({ error: "เลขรหัสของประเภทนี้ครบ 999 แล้ว" }, { status: 409 });
    }
    console.error("Receive assets error:", error);
    return Response.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  } finally {
    client.release();
  }
}
