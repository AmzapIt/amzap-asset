import { accessoryApi } from "@/lib/accessory-api";
import { editStockItem } from "@/lib/accessory-inventory";
export const runtime="nodejs";
export async function PATCH(request,{params}) {
  const {stockId}=await params;
  return accessoryApi(request, "accessory.manage",async(actor)=>({result:await editStockItem(stockId,await request.json(),actor)}),
    ()=>({category:"accessory",action:"แก้ไขรายการ Stock",accessoryStockId:stockId}));
}
