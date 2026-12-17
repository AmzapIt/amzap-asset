import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { deleteVerificationRound, getVerificationRound, issueVerification } from '@/lib/asset-verifications';

export const runtime = 'nodejs';

export async function GET(_request, { params }) {
  return assetWorkflowApi("verification.view", async () => ({ data: await getVerificationRound((await params).id) }));
}

export async function POST(request, { params }) {
  const { id } = await params;
  let userId;
  return assetWorkflowApi("verification.manage", async (account) => {
    ({ userId } = await request.json());
    return { record: await issueVerification(id, userId, account.id) };
  }, ({ record }) => ({ category: 'document', action: 'ออกใบตรวจยืนยันทรัพย์สิน', ref: record?.document_no,
    href: "/reports/verifications", employeeId: userId }));
}

export async function DELETE(request, { params }) {
  const { id } = await params;
  return assetWorkflowApi("verification.manage", async () => ({
    result: await deleteVerificationRound(id, await request.json()),
  }), () => ({ category: 'document', action: 'ลบรอบตรวจยืนยันทรัพย์สิน', ref: `รอบ #${id}` }));
}
