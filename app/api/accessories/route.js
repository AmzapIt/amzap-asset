import { accessoryApi } from "@/lib/accessory-api";
import { getAccessoryInventory } from "@/lib/accessory-read";
import { receiveAccessories } from "@/lib/accessory-inventory";

export const runtime="nodejs";
export async function GET(request) { return accessoryApi(request, "accessory.view",()=>getAccessoryInventory()); }
export async function POST(request) {
  let body;
  return accessoryApi(request, "accessory.manage",async(actor)=>({result:await receiveAccessories(body=await request.json(),actor)}),
    ({result})=>({category:"accessory",action:"รับเข้า Stock",accessoryStockId:result?.stock_item_id,detail:`${body?.quantity ?? ""} ชิ้น · คงเหลือ ${result?.available_quantity ?? "-"}`}));
}
