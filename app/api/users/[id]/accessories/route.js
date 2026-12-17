import { accessoryApi } from "@/lib/accessory-api";
import { getEmployeeAccessories } from "@/lib/accessory-read";
import { issueAccessories } from "@/lib/accessory-inventory";
export const runtime="nodejs";
export async function GET(request,{params}) {
  return accessoryApi(request, "accessory.view",async()=>getEmployeeAccessories((await params).id));
}
export async function POST(request,{params}) {
  const {id}=await params; let body;
  return accessoryApi(request, "accessory.manage",async(actor)=>({result:await issueAccessories(id,body=await request.json(),actor)}),
    ()=>({category:"accessory",action:"มอบ Accessories",accessoryStockId:body?.stock_item_id,employeeId:id,detail:`${body?.quantity ?? ""} ชิ้น`}));
}
