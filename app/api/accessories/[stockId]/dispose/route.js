import { accessoryApi } from "@/lib/accessory-api";
import { disposeStock } from "@/lib/accessory-inventory";
export const runtime="nodejs";
export async function POST(request,{params}) {
  const {stockId}=await params; let body;
  return accessoryApi(request, "accessory.manage",async(actor)=>({result:await disposeStock(stockId,body=await request.json(),actor)}),
    ()=>({category:"accessory",action:"ตัดจำหน่าย Stock",accessoryStockId:stockId,detail:`${body?.quantity ?? ""} ชิ้น${body?.reason ? ` · ${body.reason}` : ""}`}));
}
