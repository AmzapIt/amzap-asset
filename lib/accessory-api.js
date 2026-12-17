import { auth } from "@/auth";
import { requirePermission } from "@/lib/access";
import { AccessoryError } from "@/lib/accessory-inventory";
import { writeActivity } from "@/lib/asset-workflow-api";

// permission: ชื่อสิทธิ์ที่ต้องมี (lib/permissions.js) · ตรวจบัญชี active และสิทธิ์จาก Database
export async function accessoryApi(request, permission, handler, describe = null) {
  try {
    const denied=await requirePermission(request, permission); if (denied) return denied;
    const session=await auth();
    if (!session?.user?.id) return Response.json({success:false,error:"กรุณาเข้าสู่ระบบ"},{status:401});
    const result=await handler(session.user.id);
    await writeActivity(describe,result,session.user.id);
    return Response.json({success:true,...result},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    if (error instanceof AccessoryError) return Response.json({success:false,error:error.message},{status:error.status});
    if (error instanceof SyntaxError) return Response.json({success:false,error:"JSON ไม่ถูกต้อง"},{status:400});
    console.error("Accessory request failed:",error);
    return Response.json({success:false,error:"ไม่สามารถดำเนินการ Accessories ได้ กรุณาลองใหม่"},{status:500});
  }
}
