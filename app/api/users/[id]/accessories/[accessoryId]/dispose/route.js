import { accessoryApi } from "@/lib/accessory-api";
import { changeAccessoryHolding } from "@/lib/accessory-inventory";
export const runtime="nodejs";
export async function POST(request,{params}) {
  const {id,accessoryId}=await params; let body;
  return accessoryApi(request, "accessory.manage",async(actor)=>({result:await changeAccessoryHolding(id,accessoryId,"dispose",body=await request.json(),actor)}),
    ()=>({category:"accessory",action:"ตัดจำหน่าย Accessories ที่พนักงานถือ",accessoryIssueId:accessoryId,employeeId:id,
      detail:[body?.quantity!=null?`${body.quantity} ชิ้น`:"",body?.reason].filter(Boolean).join(" · ")}));
}
