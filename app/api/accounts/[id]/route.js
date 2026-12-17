import { auth } from "@/auth";
import { requirePermission } from "@/lib/access";
import { logAction } from "@/lib/log-action";
import {
  AccountError,
  updateAccount,
} from "@/lib/accounts";

export const runtime = "nodejs";

// PATCH /api/accounts/[id]
// Admin may change account profile, role, employee link, and active status.
// Password changes use separate endpoints so password data cannot be mixed
// accidentally into ordinary profile updates.
export async function PATCH(request, { params }) {
  const denied = await requirePermission(request, "account.manage");
  if (denied) return denied;

  try {
    const session = await auth();
    const { id } = await params;
    const body = await request.json();
    const account = await updateAccount(
      id,
      body,
      String(session.user.id),
    );
    await logAction({ category: "account", action: "แก้ไขบัญชีผู้ใช้", ref: account?.username || account?.email || account?.display_name,
      href: "/accounts", accountId: String(session.user.id),
      detail: Object.keys(body ?? {}).filter((key) => !/password/i.test(key)).join(", ") });

    return Response.json({ success: true, account });
  } catch (error) {
    if (error instanceof AccountError) {
      return Response.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }

    if (error instanceof SyntaxError) {
      return Response.json(
        { success: false, error: "Invalid JSON request" },
        { status: 400 },
      );
    }

    console.error("Update account error:", error);
    return Response.json(
      { success: false, error: "Unable to update account" },
      { status: 500 },
    );
  }
}
