import { auth } from "@/auth";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";
import {
  closeOffboarding,
  OffboardingError,
  startOffboarding,
} from "@/lib/offboarding";

export const runtime = "nodejs";

function respond(error) {
  if (error instanceof OffboardingError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error("Employee offboarding error:", error);
  return Response.json({ error: "ไม่สามารถบันทึกขั้นตอนลาออกได้" }, { status: 500 });
}

export async function POST(request, { params }) {
  const denied = await requirePermission(request, "offboarding.manage");
  if (denied) return denied;
  try {
    const { id } = await params;
    const session = await auth();
    const offboarding = await startOffboarding(id, String(session.user.id));
    await logAction({ category: "employee", action: "เริ่มขั้นตอนลาออก", employeeId: id, accountId: String(session.user.id) });
    return Response.json({ success: true, offboarding });
  } catch (error) {
    return respond(error);
  }
}

export async function PATCH(request, { params }) {
  const denied = await requirePermission(request, "offboarding.manage");
  if (denied) return denied;
  try {
    const { id } = await params;
    const session = await auth();
    const offboarding = await closeOffboarding(id, String(session.user.id));
    await logAction({ category: "employee", action: "ปิดเคสลาออก", employeeId: id, accountId: String(session.user.id) });
    return Response.json({ success: true, offboarding });
  } catch (error) {
    return respond(error);
  }
}
