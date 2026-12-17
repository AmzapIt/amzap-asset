import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { getVerificationRecord, updateVerificationRecord } from '@/lib/asset-verifications';

export const runtime = 'nodejs';

const ACTIONS = { signed: 'บันทึกรับใบตรวจยืนยันที่เซ็นแล้ว', cancelled: 'ยกเลิกใบตรวจยืนยัน' };

export async function GET(_request, { params }) {
  return assetWorkflowApi("verification.view", async () => ({ record: await getVerificationRecord((await params).id) }));
}

export async function PATCH(request, { params }) {
  const { id } = await params;
  let input;
  return assetWorkflowApi("verification.manage", async (account) => ({
    record: await updateVerificationRecord(id, input = await request.json(), account.id),
  }), async ({ record }) => {
    const owner = (await getVerificationRecord(id).catch(() => null)) || {};
    return { category: 'document', action: ACTIONS[record?.status] || 'แก้ไขใบตรวจยืนยัน', ref: record?.document_no,
      employeeId: owner.user_id, detail: input?.action === 'signed'
        ? [input.checkResult === 'matched' ? 'ข้อมูลตรง' : 'ข้อมูลไม่ตรง', input.notes].filter(Boolean).join(' · ')
        : input?.reason };
  });
}
