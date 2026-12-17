import { accessoryApi } from "@/lib/accessory-api";
import { changeAccessoryHolding } from "@/lib/accessory-inventory";
export const runtime="nodejs";
export async function PATCH(request,{params}) {
  const {id,accessoryId}=await params;
  return accessoryApi(request, "accessory.manage",async(actor)=>({result:await changeAccessoryHolding(id,accessoryId,"edit",await request.json(),actor)}),
    ()=>({category:"accessory",action:"แก้ไข Accessories ที่พนักงานถือ",accessoryIssueId:accessoryId,employeeId:id}));
}
